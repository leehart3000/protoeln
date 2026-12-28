import { handleAsNodeRequest } from 'cloudflare:node'
import { DurableObject } from 'cloudflare:workers'
import mongoose from 'mongoose'

import { createApp } from './app.ts'
import { readConfig } from './config.ts'
import {
  connectMongoose,
  connectWhileBlocking,
  databaseConnection,
  DatabaseUnreachableError,
} from './database-connection.ts'
import { s3Store } from './files/s3.ts'
import type { FileStore } from './files/store.ts'
import { sessionAuthenticate } from './http/session-auth.ts'
import { answerApi } from './http/worker-files.ts'
import { answerPage, isApiAddress } from './http/worker-pages.ts'

// Runs ProtoELN on Cloudflare Workers (see docs/deployment.md): the website's files are served
// by Cloudflare, and requests below /api/ go to the API, which is the same Express app as under
// Node.js (server.ts). Every other address that isn't a file is answered with the website's page,
// as a 404 if there's no page there (see http/worker-pages.ts).
//
// The API runs in one Durable Object, which keeps its MongoDB connection open between
// requests. A plain Worker can't reuse a connection from one request in the next, so it would
// have to connect to Atlas afresh for every request. Where PROTOELN_DATABASE_IDLE_SECONDS is
// set, the connection is closed after that long without a request, so that the object can sleep
// (see database-connection.ts). The Durable Object is placed in western Europe, near the Atlas
// cluster (AWS Ireland). Files are the exception: the API checks who may see one, and the Worker
// sends its bytes (see http/worker-files.ts).

interface Env {
  API: DurableObjectNamespace
  ASSETS: Fetcher
  // Settings (see .env.example), from wrangler.jsonc's vars and from secrets
  [setting: string]: unknown
}

// The port the Express app listens on, inside the Worker (no real network port is opened)
const PORT = 8080

// Settings are text; anything else in the environment (such as bindings) isn't a setting
function settingsFrom(env: Env): Record<string, string> {
  return Object.fromEntries(
    Object.entries(env).filter((entry): entry is [string, string] => typeof entry[1] === 'string'),
  )
}

let listening = false

export class Api extends DurableObject<Env> {
  private database: ReturnType<typeof databaseConnection>

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env)
    const config = readConfig(settingsFrom(env))
    const uri = config.mongodbUri
    if (uri === undefined) {
      throw new Error('Set the PROTOELN_MONGODB_URI secret (see docs/deployment.md)')
    }
    // The app is started once per Worker instance, however many times this object is made
    if (!listening) {
      createApp({
        authenticate: sessionAuthenticate(config.siteAdmins),
        config,
        workerSendsFiles: true,
      }).listen(PORT)
      listening = true
    }
    const connect = () =>
      connectMongoose(uri, {
        dbName: config.mongodbDatabase,
        maxPoolSize: 5,
        serverSelectionTimeoutMS: 10_000,
      })
    this.database = databaseConnection({
      // Holding everything back while connecting means that an object stuck there is reset,
      // after 30 seconds
      connect: () =>
        connectWhileBlocking((callback) => ctx.blockConcurrencyWhile(callback), connect),
      // Not held back: closing waits for answers on connections opened outside
      disconnect: () => mongoose.disconnect(),
      idleSeconds: config.databaseIdleSeconds,
      onStuckClosing: () => ctx.abort('Closing the database connection is stuck'),
    })
    console.log('API object started')
  }

  async fetch(request: Request): Promise<Response> {
    try {
      // Waits until the database is connected
      return await this.database.run(() => handleAsNodeRequest(PORT, request))
    } catch (error) {
      if (error instanceof DatabaseUnreachableError) {
        return Response.json({ error: error.message }, { status: error.status })
      }
      throw error
    }
  }
}

// Made when first needed, and kept for later requests
let files: FileStore | null | undefined

function fileStore(env: Env) {
  if (files === undefined) {
    const settings = readConfig(settingsFrom(env)).files
    files = settings ? s3Store(settings) : null
  }
  return files
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (isApiAddress(new URL(request.url).pathname)) {
      const api = env.API.get(env.API.idFromName('api'), { locationHint: 'weur' })
      return answerApi(
        request,
        (asked) => api.fetch(asked),
        () => fileStore(env),
      )
    }
    return answerPage(request, (asked) => env.ASSETS.fetch(asked))
  },
}

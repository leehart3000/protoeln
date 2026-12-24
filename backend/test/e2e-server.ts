import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

import express from 'express'
import { MongoMemoryReplSet } from 'mongodb-memory-server-core'
import mongoose from 'mongoose'

import { createApp } from '../src/app.ts'
import { addDemoData } from '../src/data/demo.ts'
import { SECURITY_HEADERS } from '../src/security-headers.ts'

// The site that the browser tests read (see frontend/e2e): the built website and the API on one
// address, as on Cloudflare, over a temporary database holding the example data. It's for testing
// only. It takes no database settings from the environment, so it can't reach a real database.

const HOST = '127.0.0.1'
const PORT = 4175
const WEBSITE = fileURLToPath(new URL('../../frontend/dist/', import.meta.url))

if (!existsSync(`${WEBSITE}index.html`)) {
  console.error('Build the website first (just web-build): frontend/dist is missing')
  process.exit(1)
}

// A one-member replica set, because saving uses transactions (see global-setup.ts)
const database = await MongoMemoryReplSet.create({
  replSet: { count: 1 },
  instanceOpts: [{ launchTimeout: 30_000 }],
})

async function stop() {
  // A signal from Playwright reaches the database's process too, so it may have gone before it
  // can be asked to shut down. The library then warns at length that it was refused.
  const warn = console.warn
  console.warn = (...details: unknown[]) => {
    const [first] = details
    if (!(first instanceof Error && first.message.includes('ECONNREFUSED'))) warn(...details)
  }
  await mongoose.disconnect()
  await database.stop()
  process.exit()
}
process.once('SIGINT', stop)
process.once('SIGTERM', stop)

try {
  await mongoose.connect(database.getUri(), { dbName: 'protoeln-e2e' })
  await addDemoData()
} catch (error) {
  console.error(error)
  process.exitCode = 1
  await stop()
}

const api = createApp({ publicRead: true, files: null })
const site = express()
site.disable('x-powered-by')
// Only Cloudflare adds these when deployed, so without them here nothing would show that the
// pages work under the security policy
site.use((_req, res, next) => {
  res.set(SECURITY_HEADERS)
  next()
})
site.use((req, res, next) => {
  if (req.path === '/api' || req.path.startsWith('/api/')) api(req, res, next)
  else next()
})
site.use(express.static(WEBSITE))
// Any other address is one of the website's own pages
site.use((_req, res) => {
  res.sendFile('index.html', { root: WEBSITE })
})

site.listen(PORT, HOST, (error) => {
  if (error) {
    console.error(error)
    process.exitCode = 1
    void stop()
    return
  }
  console.log(`ProtoELN test site listening on http://${HOST}:${PORT}`)
})

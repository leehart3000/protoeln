import mongoose from 'mongoose'

import { UnavailableError } from './errors.ts'

// When the API's database connection is open. It's made when a request first needs it and, where
// an idle time is set, closed again once no request has used it for that long, so that on
// Cloudflare the object holding it can sleep (see worker.ts). Nothing here is specific to
// Cloudflare, so it can be tested under Node.js.

export const CLOSING_LIMIT_MS = 5_000

export class DatabaseUnreachableError extends UnavailableError {
  constructor(cause: unknown) {
    super("The database can't be reached. Please try again in a moment.", { cause })
  }
}

// The name and message only: a whole error object can hold the database's address
function reasonFor(error: unknown) {
  return error instanceof Error ? `${error.name}: ${error.message}` : String(error)
}

export interface ConnectionOptions {
  connect: () => Promise<unknown>
  disconnect: () => Promise<unknown>
  // How long after the last request the connection is closed; null never closes it
  idleSeconds: number | null
  // Called if closing takes longer than CLOSING_LIMIT_MS, as it can for ever on a dead socket
  onStuckClosing: () => void
}

export function databaseConnection(options: ConnectionOptions) {
  const { connect, disconnect, idleSeconds, onStuckClosing } = options
  // Kept here rather than read from Mongoose, which also says "disconnected" while it has merely
  // lost touch with the database. Connecting again then would leave the old client open.
  let opening: Promise<void> | null = null
  let closing: Promise<void> | null = null
  let inProgress = 0
  let idleTimer: ReturnType<typeof setTimeout> | undefined

  async function attempt() {
    const started = Date.now()
    try {
      // Called a step later, so that even an immediate throw is caught after `opening` is set
      await Promise.resolve().then(connect)
    } catch (error) {
      opening = null
      console.error(`The database can't be reached: ${reasonFor(error)}`)
      throw new DatabaseUnreachableError(error)
    }
    console.log(`Database connected in ${Date.now() - started} ms`)
  }

  function close() {
    opening = null
    // A stuck close is never treated as closed: Mongoose could finish it later, and mark a newer
    // connection as disconnected. Requests waiting for it may fail when onStuckClosing resets
    // the object, which is accepted: the next one starts afresh.
    const limit = setTimeout(() => {
      console.error(`Closing the database connection took over ${CLOSING_LIMIT_MS / 1000} seconds`)
      onStuckClosing()
    }, CLOSING_LIMIT_MS)
    closing = (async () => {
      try {
        // A step later, as for connecting, so that `closing` is set before it can be cleared
        await Promise.resolve().then(disconnect)
        console.log('Database connection closed')
      } catch (error) {
        console.error(`Closing the database connection failed: ${reasonFor(error)}`)
      } finally {
        clearTimeout(limit)
        closing = null
      }
    })()
  }

  return {
    // Does `work` with the database connected, and counts it as in progress until it has finished
    async run<T>(work: () => Promise<T>): Promise<T> {
      inProgress += 1
      clearTimeout(idleTimer)
      try {
        while (closing !== null) await closing
        // Requests that arrive together share one attempt
        opening ??= attempt()
        await opening
        return await work()
      } finally {
        inProgress -= 1
        if (inProgress === 0 && idleSeconds !== null && opening !== null) {
          idleTimer = setTimeout(close, idleSeconds * 1000)
        }
      }
    },
  }
}

// Runs `connect` while `block` (a Durable Object's blockConcurrencyWhile) holds everything else
// back, so that its time limit applies. An error thrown inside would reset the object, so it is
// carried out and thrown afterwards.
export async function connectWhileBlocking(
  block: <T>(callback: () => Promise<T>) => Promise<T>,
  connect: () => Promise<unknown>,
) {
  const failure = await block(async () => {
    try {
      await connect()
      return null
    } catch (error) {
      return { error }
    }
  })
  if (failure !== null) throw failure.error
}

// Connects Mongoose with a new client, whatever it says it's doing. An object stopped without
// closing can leave it saying "connected", with sockets that died with the object; connecting
// would then do nothing. The old client isn't closed, as that could wait for ever.
export async function connectMongoose(uri: string, options: mongoose.ConnectOptions) {
  // Mongoose lets this be set, though its types call it read-only
  Object.assign(mongoose.connection, { readyState: mongoose.ConnectionStates.disconnected })
  await mongoose.connect(uri, options)
}

import { randomUUID } from 'node:crypto'

import mongoose from 'mongoose'
import { afterEach, beforeEach, describe, expect, inject, it, vi } from 'vitest'

import {
  CLOSING_LIMIT_MS,
  connectMongoose,
  connectWhileBlocking,
  databaseConnection,
  DatabaseUnreachableError,
  type ConnectionOptions,
} from '../src/database-connection.ts'

const IDLE = 60_000

// A promise and the means to settle it when the test chooses
function held<T = void>() {
  let resolve!: (value: T) => void
  let reject!: (error: unknown) => void
  const promise = new Promise<T>((yes, no) => {
    resolve = yes
    reject = no
  })
  return { promise, resolve, reject }
}

function setUp(options: Partial<ConnectionOptions> = {}) {
  const connect = vi.fn(options.connect ?? (async () => {}))
  const disconnect = vi.fn(options.disconnect ?? (async () => {}))
  const onStuckClosing = vi.fn()
  const connection = databaseConnection({
    idleSeconds: IDLE / 1000,
    ...options,
    connect,
    disconnect,
    onStuckClosing,
  })
  const request = () => connection.run(async () => 'answer')
  return { connection, connect, disconnect, onStuckClosing, request }
}

const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms)

describe('the database connection', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.spyOn(console, 'log').mockImplementation(() => {})
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('connects once for requests that arrive together', async () => {
    const connecting = held()
    const { connect, request } = setUp({ connect: () => connecting.promise })

    const requests = [request(), request()]
    await wait(0)
    connecting.resolve()

    expect(await Promise.all(requests)).toEqual(['answer', 'answer'])
    expect(connect).toHaveBeenCalledTimes(1)
  })

  it('does a request only once connected', async () => {
    const connecting = held()
    const { connection } = setUp({ connect: () => connecting.promise })
    const work = vi.fn(async () => {})

    const request = connection.run(work)
    await wait(0)
    expect(work).not.toHaveBeenCalled()

    connecting.resolve()
    await request
    expect(work).toHaveBeenCalledTimes(1)
  })

  it('closes only after the idle time', async () => {
    const { disconnect, request } = setUp()
    await request()

    await wait(IDLE - 1)
    expect(disconnect).not.toHaveBeenCalled()
    await wait(1)
    expect(disconnect).toHaveBeenCalledTimes(1)
    expect(console.log).toHaveBeenCalledWith('Database connection closed')
  })

  it('starts the wait again for a new request', async () => {
    const { connect, disconnect, request } = setUp()
    await request()
    await wait(IDLE - 1)
    await request()

    await wait(IDLE - 1)
    expect(disconnect).not.toHaveBeenCalled()
    await wait(1)
    expect(disconnect).toHaveBeenCalledTimes(1)
    expect(connect).toHaveBeenCalledTimes(1)
  })

  it('never closes while a request is in progress', async () => {
    const { connection, disconnect, request } = setUp()
    const long = held()
    const slow = connection.run(() => long.promise)
    await request()

    await wait(IDLE * 10)
    expect(disconnect).not.toHaveBeenCalled()

    long.resolve()
    await slow
    await wait(IDLE)
    expect(disconnect).toHaveBeenCalledTimes(1)
  })

  it('counts a request that throws as finished', async () => {
    const { connection, disconnect } = setUp()

    await expect(
      connection.run(async () => {
        throw new Error('The visitor left')
      }),
    ).rejects.toThrow('The visitor left')

    await wait(IDLE)
    expect(disconnect).toHaveBeenCalledTimes(1)
  })

  it('makes a request that arrives during closing wait, then connect', async () => {
    const closing = held()
    const { connect, request } = setUp({ disconnect: () => closing.promise })
    await request()
    await wait(IDLE)

    const next = request()
    await wait(0)
    expect(connect).toHaveBeenCalledTimes(1)

    closing.resolve()
    expect(await next).toBe('answer')
    expect(connect).toHaveBeenCalledTimes(2)
  })

  it('gives an error when connecting fails, and connects for the next request', async () => {
    const connect = vi
      .fn(async () => {})
      .mockRejectedValueOnce(new Error('No route to the database'))
    const setup = setUp({ connect })
    const work = vi.fn(async () => {})

    const error: unknown = await setup.connection.run(work).catch((caught: unknown) => caught)

    expect(error).toBeInstanceOf(DatabaseUnreachableError)
    expect(error).toMatchObject({
      status: 503,
      message: "The database can't be reached. Please try again in a moment.",
    })
    expect(work).not.toHaveBeenCalled()
    expect(console.error).toHaveBeenCalledWith(
      "The database can't be reached: Error: No route to the database",
    )
    expect(vi.getTimerCount()).toBe(0)
    expect(await setup.request()).toBe('answer')
    expect(connect).toHaveBeenCalledTimes(2)
  })

  it('still works after closing fails', async () => {
    const { connect, onStuckClosing, request } = setUp({
      disconnect: async () => {
        throw new Error('Socket gone')
      },
    })
    await request()
    await wait(IDLE)

    expect(console.error).toHaveBeenCalledWith(
      'Closing the database connection failed: Error: Socket gone',
    )
    expect(vi.getTimerCount()).toBe(0)
    expect(await request()).toBe('answer')
    expect(connect).toHaveBeenCalledTimes(2)
    expect(onStuckClosing).not.toHaveBeenCalled()
  })

  it('still works after connecting or closing throws at once', async () => {
    const connect = vi
      .fn(async () => {})
      .mockImplementationOnce(() => {
        throw new Error('Refused')
      })
    const { request } = setUp({
      connect,
      disconnect: () => {
        throw new Error('Socket gone')
      },
    })

    await expect(request()).rejects.toThrow(DatabaseUnreachableError)
    expect(await request()).toBe('answer')
    await wait(IDLE)
    expect(await request()).toBe('answer')
    expect(connect).toHaveBeenCalledTimes(3)
  })

  it('reports a close that never finishes, after 5 seconds', async () => {
    const { connect, onStuckClosing, request } = setUp({
      disconnect: () => new Promise(() => {}),
    })
    await request()
    await wait(IDLE)

    await wait(CLOSING_LIMIT_MS - 1)
    expect(onStuckClosing).not.toHaveBeenCalled()
    await wait(1)
    expect(onStuckClosing).toHaveBeenCalledTimes(1)
    expect(CLOSING_LIMIT_MS).toBe(5000)

    // It isn't treated as closed, so a request still waits
    void request()
    await wait(0)
    expect(connect).toHaveBeenCalledTimes(1)
  })

  it('leaves no timer behind after a close that finishes in time', async () => {
    const closing = held()
    const { onStuckClosing, request } = setUp({ disconnect: () => closing.promise })
    await request()
    await wait(IDLE)
    expect(vi.getTimerCount()).toBe(1)

    closing.resolve()
    await wait(0)

    expect(vi.getTimerCount()).toBe(0)
    expect(onStuckClosing).not.toHaveBeenCalled()
  })

  it('never closes without an idle time', async () => {
    const { disconnect, request } = setUp({ idleSeconds: null })
    await request()

    expect(vi.getTimerCount()).toBe(0)
    await wait(IDLE * 100)
    expect(disconnect).not.toHaveBeenCalled()
  })
})

describe('connecting while everything else is held back', () => {
  // A Durable Object's blockConcurrencyWhile resets the object if its callback throws
  function blocker() {
    const threw = vi.fn()
    const block = async <T>(callback: () => Promise<T>) => {
      try {
        return await callback()
      } catch (error) {
        threw(error)
        throw error
      }
    }
    return { block, threw }
  }

  it('connects', async () => {
    const connect = vi.fn(async () => {})
    await connectWhileBlocking(blocker().block, connect)
    expect(connect).toHaveBeenCalledTimes(1)
  })

  it('throws a connection error only once the callback has finished', async () => {
    const { block, threw } = blocker()
    const failure = new Error('Refused')

    await expect(
      connectWhileBlocking(block, async () => {
        throw failure
      }),
    ).rejects.toBe(failure)
    expect(threw).not.toHaveBeenCalled()
  })
})

describe('connecting Mongoose', () => {
  const dbName = `test-${randomUUID()}`
  const options = { dbName, maxPoolSize: 5 }
  const things = () => mongoose.connection.db!.collection('things')

  afterEach(async () => {
    await mongoose.connection.db?.dropDatabase()
    await mongoose.disconnect()
  })

  it('can connect, disconnect and connect again', async () => {
    await connectMongoose(inject('mongoUri'), options)
    await things().insertOne({ name: 'kept' })
    await mongoose.disconnect()
    await connectMongoose(inject('mongoUri'), options)

    expect(await things().countDocuments()).toBe(1)
  })

  it.each(['connected', 'connecting', 'disconnecting'] as const)(
    'makes a new client when one left behind says it is %s',
    async (state) => {
      await connectMongoose(inject('mongoUri'), options)
      const left = mongoose.connection.getClient()
      Object.assign(mongoose.connection, { readyState: mongoose.ConnectionStates[state] })

      await connectMongoose(inject('mongoUri'), options)

      expect(mongoose.connection.getClient()).not.toBe(left)
      await things().insertOne({ name: 'new' })
      expect(await things().countDocuments()).toBe(1)
      await left.close()
    },
  )
})

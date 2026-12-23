import type { AddressInfo, Server } from 'node:net'

import type { FileStore } from '../../src/files/store.ts'

// Stores whose files the tests can watch and break, and a way to run a server for them

export const CHUNK = 64 * 1024

// A file of `chunks` chunks, made only as it's read. `taken` is how many have been made, and
// `cancelled` settles when the reader gives up. With `failAfter`, it breaks after that many.
export function watchedFile(chunks: number, failAfter?: number) {
  let taken = 0
  let cancel = () => {}
  const cancelled = new Promise<void>((resolve) => {
    cancel = resolve
  })
  const body = new ReadableStream<Uint8Array>(
    {
      pull(controller) {
        if (taken === failAfter) {
          controller.error(new Error('The store broke off'))
        } else if (taken === chunks) {
          controller.close()
        } else {
          taken += 1
          controller.enqueue(new Uint8Array(CHUNK))
        }
      },
      cancel,
    },
    { highWaterMark: 0 },
  )
  return { body, size: chunks * CHUNK, taken: () => taken, cancelled }
}

// A store that has this file under every key
export function storeGiving(file: ReturnType<typeof watchedFile>): FileStore {
  return {
    async put() {},
    async get() {
      return { body: file.body, size: file.size, contentType: 'image/png' }
    },
    async has() {
      return true
    },
  }
}

export async function listening(server: Server) {
  if (!server.listening) await new Promise((resolve) => server.once('listening', resolve))
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`
}

export function wait(milliseconds: number) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds))
}

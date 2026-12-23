import { afterEach, describe, expect, it, vi } from 'vitest'

import type { FileStore } from '../../src/files/store.ts'
import { answerApi, SEND_FILE, WORKER_SENDS_FILES } from '../../src/http/worker-files.ts'
import { CHUNK, storeGiving, wait, watchedFile } from './streams.ts'

// The Worker's part in serving files, in front of made-up answers from the API. (With the real
// API behind it, see files.test.ts.)

const bytes = new TextEncoder().encode('not really a PNG')

afterEach(() => vi.restoreAllMocks())

function fileRequest(init?: RequestInit) {
  return new Request(`https://protoeln.example/api/v1/files/abc`, init)
}

// An answer from the API that hands over the file
async function handOver() {
  return new Response(null, {
    headers: {
      [SEND_FILE]: 'files/sha256/abc',
      'Content-Type': 'image/png',
      'Content-Length': '0',
      ETag: '"abc"',
    },
  })
}

// A store that only has to answer `get`
function storeAnswering(get: FileStore['get']): FileStore {
  return { put: async () => {}, has: async () => true, get }
}

describe('the Worker sending a file', () => {
  it('asks the store for it, and answers with the API’s headers and the security headers', async () => {
    const get = vi.fn(async () => ({
      body: new Blob([bytes]).stream(),
      size: bytes.byteLength,
      contentType: 'application/octet-stream',
    }))

    const response = await answerApi(fileRequest(), handOver, () => storeAnswering(get))

    expect(get).toHaveBeenCalledWith('files/sha256/abc')
    expect(response.status).toBe(200)
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(bytes)
    expect(response.headers.get('Content-Type')).toBe('image/png')
    expect(response.headers.get('Content-Length')).toBe(String(bytes.byteLength))
    expect(response.headers.get('ETag')).toBe('"abc"')
    expect(response.headers.get('X-Frame-Options')).toBe('DENY')
    expect(response.headers.has(SEND_FILE)).toBe(false)
  })

  it('takes from the store only as fast as it’s read, and stops when the reader does', async () => {
    const file = watchedFile(400)

    const response = await answerApi(fileRequest(), handOver, () => storeGiving(file))
    const reader = response.body!.getReader()
    await reader.read()
    await wait(100)

    expect(response.headers.get('Content-Length')).toBe(String(400 * CHUNK))
    expect(file.taken()).toBeLessThan(5)
    await reader.cancel()
    await file.cancelled
  })

  it('fails if the store breaks off part-way', async () => {
    const response = await answerApi(fileRequest(), handOver, () =>
      storeGiving(watchedFile(400, 3)),
    )

    await expect(response.arrayBuffer()).rejects.toThrow('The store broke off')
  })

  it.each<[string, number, string, FileStore['get']]>([
    ['"not found" when the store hasn’t got the file', 404, 'File not found', async () => null],
    [
      'a server error when the store fails',
      500,
      'Something went wrong',
      async () => {
        throw new Error('The store is down')
      },
    ],
  ])('answers %s, and logs it', async (_description, status, error, get) => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})

    const response = await answerApi(fileRequest(), handOver, () => storeAnswering(get))

    expect(response.status).toBe(status)
    expect(await response.json()).toEqual({ error })
    expect(response.headers.get('X-Frame-Options')).toBe('DENY')
    expect(response.headers.has('ETag')).toBe(false)
    expect(response.headers.has(SEND_FILE)).toBe(false)
    expect(log).toHaveBeenCalled()
  })
})

describe('the Worker passing on other answers', () => {
  it('passes on a file from an older API, which sends it itself', async () => {
    const get = vi.fn(async () => null)
    const old = async () =>
      new Response(bytes, { headers: { 'Content-Type': 'image/png', ETag: '"abc"' } })

    const response = await answerApi(fileRequest(), old, () => storeAnswering(get))

    expect(new Uint8Array(await response.arrayBuffer())).toEqual(bytes)
    expect(response.headers.get('ETag')).toBe('"abc"')
    expect(response.headers.get('X-Frame-Options')).toBe('DENY')
    expect(get).not.toHaveBeenCalled()
  })

  it('tells the API it can send files, and passes the request and a redirect on', async () => {
    let asked: Request | undefined
    const api = async (request: Request) => {
      asked = request
      return new Response(null, {
        status: 302,
        headers: { Location: 'https://orcid.example/', 'Set-Cookie': 'a=b' },
      })
    }
    const request = new Request('https://protoeln.example/api/v1/anything', {
      method: 'POST',
      body: '{"title":"Gel"}',
      redirect: 'manual',
      // What a visitor says about it doesn't count
      headers: { [WORKER_SENDS_FILES]: 'false' },
    })

    const response = await answerApi(request, api, () => null)

    expect(asked!.headers.get(WORKER_SENDS_FILES)).toBe('true')
    expect(asked!.method).toBe('POST')
    expect(asked!.redirect).toBe('manual')
    expect(await asked!.text()).toBe('{"title":"Gel"}')
    expect(response.status).toBe(302)
    expect(response.headers.get('Location')).toBe('https://orcid.example/')
    expect(response.headers.get('Set-Cookie')).toBe('a=b')
  })
})

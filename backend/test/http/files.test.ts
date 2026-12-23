import { get, type IncomingMessage } from 'node:http'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'

import { createEntry, createVersion, saveDraft } from '../../src/data/entries.ts'
import { MAX_FILE_BYTES, sha256Of, storeFile } from '../../src/data/files.ts'
import { FileModel } from '../../src/data/models/file.ts'
import { NotebookModel } from '../../src/data/models/notebook.ts'
import { ProjectModel } from '../../src/data/models/project.ts'
import { UserModel } from '../../src/data/models/user.ts'
import { fileKey, memoryStore, type FileStore } from '../../src/files/store.ts'
import { answerApi, SEND_FILE, WORKER_SENDS_FILES } from '../../src/http/worker-files.ts'
import { startDatabase, stopDatabase } from '../database.ts'
import { api, testApp } from './api.ts'
import { listening, storeGiving, wait, watchedFile } from './streams.ts'

// Images in entries: one in a public project's entry, one in a private project's entry, and
// one shown only by an earlier version of an entry

const store = memoryStore()
const ids = { member: '', outsider: '' }
const files = { open: '', closed: '', old: '', sheet: '' }
let sheetEntryCode = ''

function image(name: string) {
  return new TextEncoder().encode(`not really a PNG: ${name}`) as Uint8Array<ArrayBuffer>
}

function showing(fileId: string) {
  return { type: 'doc', content: [{ type: 'fileBlock', attrs: { fileId, alt: 'A gel' } }] }
}

beforeAll(async () => {
  await startDatabase()
  const [member, outsider] = await UserModel.create([
    { orcid: '0000-0002-1825-0097', name: 'Member' },
    { orcid: '0000-0002-1694-233X', name: 'Outsider' },
  ])
  ids.member = member!._id.toHexString()
  ids.outsider = outsider!._id.toHexString()
  const [open, closed] = await ProjectModel.create([
    { code: 'OPEN', title: 'Open', publicRead: true, members: [] },
    { code: 'LAB', title: 'Lab', members: [{ userId: member!._id, role: 'contributor' }] },
  ])
  const [openBook, labBook] = await NotebookModel.create([
    { projectId: open!._id, ownerId: member!._id, title: 'Open book' },
    { projectId: closed!._id, ownerId: member!._id, title: 'Lab book' },
  ])

  const keep = (name: string) =>
    storeFile({ store, body: image(name), contentType: 'image/png', name, userId: member!._id })
  files.open = await keep('open.png')
  files.closed = await keep('closed.png')
  files.old = await keep('old.png')
  files.sheet = await storeFile({
    store,
    body: new TextEncoder().encode('a,b\n1,2\n') as Uint8Array<ArrayBuffer>,
    contentType: 'text/csv',
    name: 'Résultats 1.csv',
    userId: member!._id,
  })

  await createEntry({
    notebookId: openBook!._id,
    authorId: member!._id,
    kind: 'experiment',
    title: 'Open gel',
    content: showing(files.open),
  })
  await createEntry({
    notebookId: labBook!._id,
    authorId: member!._id,
    kind: 'experiment',
    title: 'Lab gel',
    content: showing(files.closed),
  })
  const withSheet = await createEntry({
    notebookId: openBook!._id,
    authorId: member!._id,
    kind: 'experiment',
    title: 'Results',
    content: { type: 'doc', content: [{ type: 'fileBlock', attrs: { fileId: files.sheet } }] },
  })
  sheetEntryCode = withSheet.code
  // Version 1 shows the old image; the draft has since dropped it
  const changed = await createEntry({
    notebookId: openBook!._id,
    authorId: member!._id,
    kind: 'experiment',
    title: 'Changed gel',
    content: showing(files.old),
  })
  await createVersion({ entryId: changed._id, userId: member!._id })
  await saveDraft({
    entryId: changed._id,
    userId: member!._id,
    basedOn: changed.updatedAt,
    title: 'Changed gel',
    content: { type: 'doc', content: [] },
  })
})
afterAll(stopDatabase)

describe('storeFile', () => {
  it('keeps a file once, by its SHA-256, however often it is added', async () => {
    const again = await storeFile({
      store,
      body: image('open.png'),
      contentType: 'image/png',
      name: 'copy.png',
      userId: ids.member,
    })

    expect(again).toBe(files.open)
    expect(files.open).toBe(sha256Of(image('open.png')))
    expect(await store.has(fileKey(files.open))).toBe(true)
    expect(await FileModel.countDocuments({ sha256: files.open })).toBe(1)
  })
})

describe('GET /api/v1/files/:sha256', () => {
  it('serves an image in a public project to anyone', async () => {
    const response = await api({ files: store }).get(`/api/v1/files/${files.open}`)

    expect(response.status).toBe(200)
    expect(response.headers['content-type']).toBe('image/png')
    expect(response.headers['cache-control']).toBe('private, max-age=3600')
    expect(Buffer.from(response.body).toString()).toBe('not really a PNG: open.png')
  })

  it('serves an image in a private project only to its members', async () => {
    const member = await api({ files: store })
      .get(`/api/v1/files/${files.closed}`)
      .set('X-Test-User', ids.member)
    const outsider = await api({ files: store })
      .get(`/api/v1/files/${files.closed}`)
      .set('X-Test-User', ids.outsider)
    const anonymous = await api({ files: store }).get(`/api/v1/files/${files.closed}`)

    expect(member.status).toBe(200)
    expect(outsider.status).toBe(404)
    expect(anonymous.status).toBe(404)
  })

  it('serves an image that only an earlier version shows', async () => {
    const response = await api({ files: store }).get(`/api/v1/files/${files.old}`)

    expect(response.status).toBe(200)
  })

  it('says "not found" for an unknown file, an invalid id, or a site with no file store', async () => {
    const unknown = await api({ files: store }).get(`/api/v1/files/${'0'.repeat(64)}`)
    const invalid = await api({ files: store }).get('/api/v1/files/../../etc/passwd')
    const noStore = await api({ files: null }).get(`/api/v1/files/${files.open}`)

    expect(unknown.status).toBe(404)
    expect(invalid.status).toBe(404)
    expect(noStore.status).toBe(404)
  })

  it('lists the files an entry shows, for its draft and versions', async () => {
    const { EntryModel } = await import('../../src/data/models/entry.ts')
    const entry = await EntryModel.findOne({ title: 'Open gel' }).orFail().lean()

    expect(entry.files).toEqual([files.open])
  })
})

// The store, noting whether it was asked, and any way a test wants it to behave instead
function watchedStore(changes: Partial<FileStore> = {}) {
  return {
    put: store.put,
    get: vi.fn(changes.get ?? store.get),
    has: vi.fn(changes.has ?? store.has),
  }
}

const sharedHeaders = [
  'content-type',
  'content-length',
  'content-disposition',
  'cache-control',
  'etag',
  'cross-origin-resource-policy',
]

function pick(headers: Record<string, unknown>) {
  return Object.fromEntries(sharedHeaders.map((name) => [name, headers[name]]))
}

describe('a file’s answer', () => {
  afterEach(() => vi.restoreAllMocks())

  it('has the exact bytes, and says what they are', async () => {
    const response = await api({ files: store }).get(`/api/v1/files/${files.open}`)

    expect(Buffer.from(response.body)).toEqual(Buffer.from(image('open.png')))
    expect(pick(response.headers)).toEqual({
      'content-type': 'image/png',
      'content-length': String(image('open.png').byteLength),
      'content-disposition': 'inline',
      'cache-control': 'private, max-age=3600',
      etag: `"${files.open}"`,
      'cross-origin-resource-policy': 'same-origin',
    })
  })

  it('to HEAD is the same as to GET, without reading the file', async () => {
    const watched = watchedStore()

    const head = await api({ files: watched }).head(`/api/v1/files/${files.sheet}`)
    const whole = await api({ files: store }).get(`/api/v1/files/${files.sheet}`)

    expect(head.status).toBe(200)
    expect(pick(head.headers)).toEqual(pick(whole.headers))
    expect(watched.get).not.toHaveBeenCalled()
  })

  it('is "not modified" when the browser has the file, without asking the store', async () => {
    const watched = watchedStore()

    const response = await api({ files: watched })
      .get(`/api/v1/files/${files.open}`)
      .set('If-None-Match', `"${files.open}"`)

    expect(response.status).toBe(304)
    expect(response.headers.etag).toBe(`"${files.open}"`)
    expect(response.headers['cache-control']).toBe('private, max-age=3600')
    expect(watched.get).not.toHaveBeenCalled()
    expect(watched.has).not.toHaveBeenCalled()
  })

  it('is "not found" to someone who can’t read it, even if they have it already', async () => {
    const watched = watchedStore()

    const response = await api({ files: watched })
      .get(`/api/v1/files/${files.closed}`)
      .set('X-Test-User', ids.outsider)
      .set('If-None-Match', `"${files.closed}"`)

    expect(response.status).toBe(404)
    expect(response.body).toEqual({ error: 'File not found' })
    expect(response.headers.etag).not.toBe(`"${files.closed}"`)
    expect(watched.get).not.toHaveBeenCalled()
    expect(watched.has).not.toHaveBeenCalled()
  })

  it.each(['get', 'head'] as const)(
    'is "not found", and logged, to %s when the store hasn’t got it',
    async (method) => {
      const log = vi.spyOn(console, 'error').mockImplementation(() => {})
      const empty = memoryStore()

      const response = await api({ files: empty })[method](`/api/v1/files/${files.open}`)

      expect(response.status).toBe(404)
      expect(response.headers['cache-control']).toBeUndefined()
      expect(log).toHaveBeenCalledWith(expect.stringContaining(files.open))
    },
  )

  it('is a server error when the store fails before anything is sent', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const broken = watchedStore({
      get: async () => {
        throw new Error('The store is down')
      },
    })

    const response = await api({ files: broken }).get(`/api/v1/files/${files.open}`)

    expect(response.status).toBe(500)
    expect(response.body).toEqual({ error: 'Something went wrong' })
    expect(response.headers['content-disposition']).toBeUndefined()
  })
})

describe('a file on its way', () => {
  afterEach(() => vi.restoreAllMocks())

  // Runs the API for real, so a test can read slowly, or leave
  async function serving(files: FileStore, test: (address: string) => Promise<void>) {
    const server = testApp({ files }).listen(0, '127.0.0.1')
    try {
      await test(await listening(server))
    } finally {
      server.closeAllConnections()
      server.close()
    }
  }

  function answerTo(address: string) {
    return new Promise<IncomingMessage>((resolve) => {
      get(address, { agent: false }, resolve)
    })
  }

  it('is taken from the store only as fast as it’s read, and no more once the reader leaves', async () => {
    const file = watchedFile(400)

    await serving(storeGiving(file), async (address) => {
      const response = await answerTo(`${address}/api/v1/files/${files.open}`)
      await wait(500)

      expect(file.taken()).toBeLessThan(200)
      response.destroy()
      await file.cancelled
    })
  })

  it('fails, and is logged, if the store breaks off part-way', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})

    await serving(storeGiving(watchedFile(400, 3)), async (address) => {
      const response = await fetch(`${address}/api/v1/files/${files.open}`)

      expect(response.status).toBe(200)
      await expect(response.arrayBuffer()).rejects.toThrow()
    })

    expect(log).toHaveBeenCalledWith(expect.stringContaining('part-way'), expect.any(Error))
  })

  it('is let go if the visitor leaves before the store answers', async () => {
    const file = watchedFile(400)
    let asked = () => {}
    let answer = () => {}
    const wasAsked = new Promise<void>((resolve) => {
      asked = resolve
    })
    const mayAnswer = new Promise<void>((resolve) => {
      answer = resolve
    })
    const slow = storeGiving(file)
    const slowStore: FileStore = {
      ...slow,
      async get(key) {
        asked()
        await mayAnswer
        return slow.get(key)
      },
    }

    await serving(slowStore, async (address) => {
      const request = get(`${address}/api/v1/files/${files.open}`, { agent: false })
      request.on('error', () => {})
      await wasAsked
      request.destroy()
      await wait(200)
      answer()
      await file.cancelled
    })
  })
})

describe('handing a file over to the Worker', () => {
  it('sends the file’s key instead of the file, on Cloudflare, when the Worker asks', async () => {
    const watched = watchedStore()

    const response = await api({ files: watched, workerSendsFiles: true })
      .get(`/api/v1/files/${files.open}`)
      .set(WORKER_SENDS_FILES, 'true')

    expect(response.status).toBe(200)
    expect(response.headers[SEND_FILE.toLowerCase()]).toBe(fileKey(files.open))
    expect(response.headers['content-type']).toBe('image/png')
    expect(response.headers['content-length']).toBe('0')
    expect(watched.get).not.toHaveBeenCalled()
  })

  it('checks access first', async () => {
    const response = await api({ files: store, workerSendsFiles: true })
      .get(`/api/v1/files/${files.closed}`)
      .set(WORKER_SENDS_FILES, 'true')

    expect(response.status).toBe(404)
    expect(response.headers[SEND_FILE.toLowerCase()]).toBeUndefined()
  })

  it.each([
    ['the Worker doesn’t ask, as an older one won’t', true, false],
    ['a visitor asks, where there is no Worker', false, true],
  ])('sends the file itself when %s', async (_description, workerSendsFiles, asks) => {
    const request = api({ files: store, workerSendsFiles }).get(`/api/v1/files/${files.open}`)

    const response = await (asks ? request.set(WORKER_SENDS_FILES, 'true') : request)

    expect(response.headers[SEND_FILE.toLowerCase()]).toBeUndefined()
    expect(Buffer.from(response.body)).toEqual(Buffer.from(image('open.png')))
  })
})

// The Worker (see worker-files.ts) with the real API behind it, standing in for the Durable
// Object
describe('a file sent by the Worker', () => {
  async function throughWorker(path: string, init: RequestInit = {}) {
    const server = testApp({ files: store, workerSendsFiles: true }).listen(0, '127.0.0.1')
    const address = await listening(server)
    const watched = watchedStore()
    try {
      const response = await answerApi(
        new Request(`https://protoeln.example${path}`, init),
        ({ method, headers }) => fetch(`${address}${path}`, { method, headers }),
        () => watched,
      )
      const body = new Uint8Array(await response.arrayBuffer())
      return { response, body, get: watched.get }
    } finally {
      server.close()
    }
  }

  it('has the store’s bytes and the API’s headers', async () => {
    const { response, body } = await throughWorker(`/api/v1/files/${files.open}`)

    expect(response.status).toBe(200)
    expect(body).toEqual(image('open.png'))
    expect(response.headers.get('Content-Type')).toBe('image/png')
    expect(response.headers.get('Content-Length')).toBe(String(body.byteLength))
    expect(response.headers.get('Content-Disposition')).toBe('inline')
    expect(response.headers.get('Cache-Control')).toBe('private, max-age=3600')
    expect(response.headers.get('ETag')).toBe(`"${files.open}"`)
    expect(response.headers.get('Cross-Origin-Resource-Policy')).toBe('same-origin')
    expect(response.headers.has(SEND_FILE)).toBe(false)
  })

  it('isn’t read for HEAD', async () => {
    const { response, get } = await throughWorker(`/api/v1/files/${files.open}`, {
      method: 'HEAD',
    })

    expect(response.status).toBe(200)
    expect(response.headers.get('Content-Length')).toBe(String(image('open.png').byteLength))
    expect(response.headers.has(SEND_FILE)).toBe(false)
    expect(get).not.toHaveBeenCalled()
  })

  it('isn’t sent to someone who names it in a header themselves', async () => {
    const { response, get } = await throughWorker(`/api/v1/files/${files.closed}`, {
      headers: { [SEND_FILE]: fileKey(files.closed), [WORKER_SENDS_FILES]: 'true' },
    })

    expect(response.status).toBe(404)
    expect(response.headers.has(SEND_FILE)).toBe(false)
    expect(get).not.toHaveBeenCalled()
  })
})

describe('downloads', () => {
  it('are only ever downloaded, with their names', async () => {
    const response = await api({ files: store }).get(`/api/v1/files/${files.sheet}`)

    expect(response.status).toBe(200)
    expect(response.headers['content-type']).toMatch(/^text\/csv/)
    expect(response.headers['content-disposition']).toBe(
      `attachment; filename="R_sultats 1.csv"; filename*=UTF-8''R%C3%A9sultats%201.csv`,
    )
  })

  it('are listed with an entry, with their names, types and sizes', async () => {
    const response = await api({ files: store }).get(`/api/v1/entries/${sheetEntryCode}`)

    expect(response.body.entry.contentFiles).toEqual({
      [files.sheet]: { name: 'Résultats 1.csv', contentType: 'text/csv', size: 8 },
    })
  })

  it('are refused if they have macros, or are too big', async () => {
    const keep = (
      body: Uint8Array<ArrayBuffer>,
      contentType:
        | 'application/vnd.ms-excel'
        | 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
        | 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
        | 'text/csv',
    ) => storeFile({ store, body, contentType, name: 'x', userId: ids.member })
    const xlsm = new TextEncoder().encode('PK...xl/vbaProject.bin...') as Uint8Array<ArrayBuffer>
    const xls = new Uint8Array(Buffer.from('....\u0000_VBA_PROJECT....', 'utf16le'))
    const docm = new TextEncoder().encode('PK..word/vbaProject.bin..') as Uint8Array<ArrayBuffer>

    await expect(
      keep(xlsm, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'),
    ).rejects.toThrow(/macros/)
    await expect(keep(xls, 'application/vnd.ms-excel')).rejects.toThrow(/macros/)
    await expect(
      keep(docm, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'),
    ).rejects.toThrow(/macros/)
    await expect(keep(new Uint8Array(MAX_FILE_BYTES + 1), 'text/csv')).rejects.toThrow(/at most/)
  })
})

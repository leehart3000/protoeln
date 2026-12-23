import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import type { ReadableStream as NodeReadableStream } from 'node:stream/web'
import { Router } from 'express'

import { canRead } from '../access.ts'
import { findFile, projectsShowing } from '../data/files.ts'
import { isImage } from '../data/models/file.ts'
import { NotFoundError } from '../errors.ts'
import { fileKey, type FileStore } from '../files/store.ts'
import { sitePublicRead, userOf } from './context.ts'
import { SEND_FILE, WORKER_SENDS_FILES } from './worker-files.ts'

// Serves the files entries show, such as images, to whoever can read an entry (a draft or a
// version) that shows them; to anyone else, and on a site with no file store, a file is "not
// found", as a private project is. Files are found by their SHA-256 and never change. Images
// are shown in pages; anything else (such as a spreadsheet or a PDF) is only ever downloaded,
// with its name.
//
// A file is never held whole in memory: it's streamed from the store as fast as the visitor
// reads it, or, on Cloudflare, sent by the Worker (see worker-files.ts).

// How a download is named: plainly for older browsers, and exactly (RFC 6266)
function downloadAs(name: string) {
  const plain = name.replace(/[^\x20-\x7e]|["\\]/g, '_') || 'file'
  return `attachment; filename="${plain}"; filename*=UTF-8''${encodeURIComponent(name)}`
}

// With `workerSendsFiles`, a request from the Worker saying it can send files is answered by
// handing the file over to it. Without it, that request header does nothing.
export function fileRoutes(store: FileStore | null, workerSendsFiles = false) {
  const router = Router()

  router.get('/files/:sha256', async (req, res) => {
    const file = await findFile(req.params.sha256)
    if (file === null || store === null) throw new NotFoundError('File not found')
    const user = userOf(res)
    const publicRead = sitePublicRead(res)
    const projects = await projectsShowing(file.sha256)
    if (!projects.some((project) => canRead(project, user, publicRead))) {
      throw new NotFoundError('File not found')
    }
    const key = fileKey(file.sha256)
    const headers = {
      'Content-Disposition': isImage(file.contentType) ? 'inline' : downloadAs(file.name),
      // A file never changes, but who can see it can, so only the browser keeps a copy
      'Cache-Control': 'private, max-age=3600',
      ETag: `"${file.sha256}"`,
      'Cross-Origin-Resource-Policy': 'same-origin',
    }
    // As recorded when it was added: an image type browsers show safely, or a download
    const withType = { ...headers, 'Content-Type': file.contentType }
    const missing = () => {
      console.error(`File ${file.sha256} is recorded, but isn't in the file store`)
      return new NotFoundError('File not found')
    }

    // The browser has it already: the store isn't asked. (req.fresh compares with the ETag set
    // on the response, which an error must not carry.)
    res.set('ETag', headers.ETag)
    if (req.fresh) {
      res.status(304).set(headers).end()
      return
    }
    res.removeHeader('ETag')

    if (req.method === 'HEAD') {
      if (!(await store.has(key))) throw missing()
      res.set(withType).set('Content-Length', String(file.size)).end()
      return
    }

    if (workerSendsFiles && req.get(WORKER_SENDS_FILES) === 'true') {
      res.set(withType).set(SEND_FILE, key).end()
      return
    }

    const stored = await store.get(key)
    if (stored === null) throw missing()
    // The visitor left while the store was being asked
    if (res.closed || res.destroyed) {
      await stored.body.cancel()
      return
    }
    res.set(withType).set('Content-Length', String(stored.size ?? file.size))
    try {
      // Waits for a slow reader; if either side stops, so does the other
      await pipeline(Readable.fromWeb(stored.body as NodeReadableStream), res)
    } catch (error) {
      // The answer has started, so all that can be done is to break it off (which pipeline
      // has), so the visitor's download fails. A visitor leaving isn't a fault.
      if ((error as NodeJS.ErrnoException).code !== 'ERR_STREAM_PREMATURE_CLOSE') {
        console.error(`File ${file.sha256} stopped part-way`, error)
      }
    }
  })

  return router
}

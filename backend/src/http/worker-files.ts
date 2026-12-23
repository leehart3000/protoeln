import type { FileStore } from '../files/store.ts'
import { withSecurityHeaders } from '../security-headers.ts'

// The Worker's part in serving files on Cloudflare (see worker.ts). A file sent through Express
// would pile up in the Durable Object's memory, as the Workers runtime takes everything written
// to a response at once, however slowly the visitor reads. So the Worker says it can send files
// itself, and for a file Express only does the checks (see file-routes.ts): it answers with the
// headers, no body, and the file's key in the store. The Worker then answers with the store's
// own stream.
//
// Nothing here is specific to Cloudflare, so it can be tested under Node.js.

// In a request: the Worker can send files itself
export const WORKER_SENDS_FILES = 'X-ProtoELN-Worker-Sends-Files'
// In a response, never passed to the visitor: the key of the file to send
export const SEND_FILE = 'X-ProtoELN-Send-File'

function refusal(status: number, error: string) {
  return withSecurityHeaders(Response.json({ error }, { status }))
}

// Answers an API request: `askApi` passes it to the API, and `fileStore` gives where files are
// kept
export async function answerApi(
  request: Request,
  askApi: (request: Request) => Promise<Response>,
  fileStore: () => FileStore | null,
): Promise<Response> {
  const asked = new Request(request)
  // Set on every request, replacing anything the visitor sent, rather than by matching the
  // path, which Express reads more loosely than a simple comparison would
  asked.headers.set(WORKER_SENDS_FILES, 'true')
  const answer = await askApi(asked)
  const key = answer.headers.get(SEND_FILE)
  // Anything else is passed on as it is, including a file from an API that doesn't yet hand
  // files over (during a deploy)
  if (key === null) return withSecurityHeaders(answer)

  // The hand-over's own body is empty
  await answer.body?.cancel()
  const headers = new Headers(answer.headers)
  headers.delete(SEND_FILE)
  headers.delete('Content-Length')

  let stored
  try {
    stored = (await fileStore()?.get(key)) ?? null
  } catch (error) {
    console.error(error)
    return refusal(500, 'Something went wrong')
  }
  if (stored === null) {
    console.error(`${key} is recorded, but isn't in the file store`)
    return refusal(404, 'File not found')
  }
  if (stored.size !== null) headers.set('Content-Length', String(stored.size))
  // The store's stream itself, so that nothing here collects the file
  return withSecurityHeaders(new Response(stored.body, { status: answer.status, headers }))
}

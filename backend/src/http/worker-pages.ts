import { withSecurityHeaders } from '../security-headers.ts'
import { isPageAddress } from './page-addresses.ts'

// The Worker's part in serving the website on Cloudflare (see worker.ts). Cloudflare sends the
// website's files without the Worker, so what reaches it is the API, and every address that
// isn't a file: the pages, which all get index.html, and addresses that don't exist, which get it
// too, but as a 404.
//
// Nothing here is specific to Cloudflare, so it can be tested under Node.js.

// Only what is below /api/: "/api" alone is an unknown address, which mustn't wake the API
export function isApiAddress(pathname: string) {
  return pathname.startsWith('/api/')
}

// Answers a request that isn't for the API: `askAssets` asks for one of the website's files
export async function answerPage(
  request: Request,
  askAssets: (request: Request) => Promise<Response>,
): Promise<Response> {
  const { method, url } = request
  if (method !== 'GET' && method !== 'HEAD') {
    return withSecurityHeaders(new Response(null, { status: 405, headers: { Allow: 'GET, HEAD' } }))
  }
  // "/" is index.html (asking for /index.html gets a redirect). None of the visitor's headers go
  // with it: with If-None-Match, the answer could be a 304, which would hide the 404.
  const answer = await askAssets(new Request(new URL('/', url), { method }))
  // Its security headers come from _headers, so none are added here
  if (answer.status !== 200 || isPageAddress(new URL(url).pathname)) return answer
  return new Response(answer.body, { status: 404, headers: answer.headers })
}

import { describe, expect, it, vi } from 'vitest'

import { answerPage, isApiAddress } from '../../src/http/worker-pages.ts'

// The Worker's part in serving the website, in front of a stand-in for Cloudflare's files

const PAGE = '<div id="app"></div>'
const HEADERS = {
  'Content-Type': 'text/html',
  'Content-Security-Policy': "default-src 'self'",
  ETag: '"abc"',
}

// Answers as Cloudflare does for "/", with a 304 to someone who has the page already
function assets() {
  return vi.fn(async (request: Request) => {
    if (request.headers.get('If-None-Match') === HEADERS.ETag) {
      return new Response(null, { status: 304, headers: HEADERS })
    }
    return new Response(request.method === 'HEAD' ? null : PAGE, { headers: HEADERS })
  })
}

function visit(path: string, init?: RequestInit) {
  return new Request(new URL(path, 'https://protoeln.example'), init)
}

describe.each([
  ['a page', '/entries', 200],
  ['a page about a record that may not be there', '/entries/ELN-2099-9999', 200],
  ['an address with no page', '/no-such-page', 404],
  ['"/api" alone', '/api', 404],
])('the Worker answering %s', (_description, path, status) => {
  it(`sends the website’s page, with status ${status} and its headers`, async () => {
    const files = assets()

    const response = await answerPage(visit(path), files)

    expect(response.status).toBe(status)
    expect(await response.text()).toBe(PAGE)
    expect(Object.fromEntries(response.headers)).toEqual(Object.fromEntries(new Headers(HEADERS)))
    expect(files.mock.calls[0]![0].url).toBe('https://protoeln.example/')
  })

  it('answers HEAD in the same way, with no body', async () => {
    const files = assets()

    const response = await answerPage(visit(path, { method: 'HEAD' }), files)

    expect(response.status).toBe(status)
    expect(await response.text()).toBe('')
    expect(files.mock.calls[0]![0].method).toBe('HEAD')
  })

  it('passes on none of the visitor’s headers, so a 304 can’t hide the status', async () => {
    const files = assets()

    const response = await answerPage(
      visit(path, { headers: { 'If-None-Match': HEADERS.ETag, Cookie: 'a=b' } }),
      files,
    )

    expect(response.status).toBe(status)
    expect([...files.mock.calls[0]![0].headers]).toEqual([])
  })
})

describe('the Worker answering for the website', () => {
  it.each([
    ['/entries?from=mail', 200],
    ['/no-such-page?from=/entries', 404],
  ])('goes by the path of %s, and asks for "/" alone', async (path, status) => {
    const files = assets()

    const response = await answerPage(visit(path), files)

    expect(response.status).toBe(status)
    expect(files.mock.calls[0]![0].url).toBe('https://protoeln.example/')
  })

  it.each(['POST', 'PUT', 'DELETE', 'OPTIONS'])(
    'refuses %s, with the security headers',
    async (method) => {
      const files = assets()

      const response = await answerPage(visit('/entries', { method }), files)

      expect(response.status).toBe(405)
      expect(response.headers.get('Allow')).toBe('GET, HEAD')
      expect(response.headers.get('X-Frame-Options')).toBe('DENY')
      expect(await response.text()).toBe('')
      expect(files).not.toHaveBeenCalled()
    },
  )

  it.each(['/entries', '/no-such-page'])(
    'passes on an answer for %s that isn’t 200, never as a 404',
    async (path) => {
      const failure = new Response('Broken', { status: 500 })

      const response = await answerPage(visit(path), async () => failure)

      expect(response).toBe(failure)
    },
  )
})

describe('the Worker telling the API from the website', () => {
  it.each(['/api/', '/api/v1/entries'])('counts %s as the API', (path) => {
    expect(isApiAddress(path)).toBe(true)
  })

  it.each(['/api', '/apis', '/entries', '/'])('doesn’t count %s', (path) => {
    expect(isApiAddress(path)).toBe(false)
  })
})

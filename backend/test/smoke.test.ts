import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'

import { afterEach, describe, expect, it } from 'vitest'

import { smokeTest, type SmokeOptions } from '../src/smoke.ts'

const COMMIT = 'dc0da77e1b2c3d4e5f60718293a4b5c6d7e8f901'
const PAGE =
  '<!doctype html><script src="/theme.js"></script>' +
  '<script type="module" crossorigin src="/assets/index-abc.js"></script><div id="app"></div>'

interface Answer {
  status?: number
  type?: string
  policy?: string | null
  body: string
}

const JSON_TYPE = 'application/json'

// A small stand-in for a deployed site. As on Cloudflare, an unknown address gets the page, as
// a 404.
function answers(): Record<string, Answer> {
  return {
    '/': { body: PAGE },
    '/assets/index-abc.js': { type: 'text/javascript', body: 'const v="0.1.10/dc0da77"' },
    '/api/v1/health': { type: JSON_TYPE, body: '{"status":"ok","commit":"dc0da77"}' },
    '/api/v1/entries': { type: JSON_TYPE, body: '[{"code":"ELN-2026-0001"}]' },
    '/api/v1/me': { type: JSON_TYPE, body: '{"user":null,"readOnly":true,"publicRead":true}' },
  }
}

let server: Server | undefined

afterEach(async () => {
  await new Promise((resolve) => (server ? server.close(resolve) : resolve(undefined)))
  server = undefined
})

async function run(
  answerTo: (path: string) => Answer | undefined,
  options: Partial<SmokeOptions> = {},
) {
  server = createServer((req, res) => {
    const answer = answerTo(req.url ?? '/') ?? { status: 404, body: PAGE }
    const policy = answer.policy === undefined ? "default-src 'self'" : answer.policy
    if (policy !== null) res.setHeader('Content-Security-Policy', policy)
    res.setHeader('Content-Type', answer.type ?? 'text/html')
    res.statusCode = answer.status ?? 200
    res.end(answer.body)
  })
  await new Promise<void>((resolve) => server!.listen(0, '127.0.0.1', resolve))
  const lines: string[] = []
  const passed = await smokeTest({
    site: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    commit: COMMIT,
    demo: true,
    waitMs: 0,
    everyMs: 5,
    log: (line) => lines.push(line),
    ...options,
  })
  return { passed, lines, failed: lines.filter((line) => line.startsWith('FAIL')) }
}

describe('the smoke test', () => {
  it('passes a site that is up, on the right commit', async () => {
    const site = answers()
    const { passed, lines } = await run((path) => site[path])

    expect(lines).toEqual([
      'ok    website',
      'ok    missing page',
      'ok    API',
      'ok    entries',
      'ok    read-only',
    ])
    expect(passed).toBe(true)
  })

  it('fails a site that answers 200 to everything', async () => {
    const site = answers()
    const { passed, failed } = await run((path) => site[path] ?? { body: PAGE })

    expect(failed).toEqual(['FAIL  missing page: /no-such-page answered 200'])
    expect(passed).toBe(false)
  })

  const broken: [string, string, Answer, string][] = [
    ['another page', '/', { body: '<p>Hello</p>' }, "FAIL  website: / isn't ProtoELN's page"],
    [
      'a page with no security policy',
      '/',
      { body: PAGE, policy: null },
      'FAIL  website: / has no Content-Security-Policy',
    ],
    [
      'a missing page with nothing to show',
      '/no-such-page',
      { status: 404, body: '' },
      "FAIL  missing page: /no-such-page isn't ProtoELN's page",
    ],
    [
      'a missing page with no security policy',
      '/no-such-page',
      { status: 404, body: PAGE, policy: null },
      'FAIL  missing page: /no-such-page has no Content-Security-Policy',
    ],
    [
      'a missing script, answered with the page',
      '/assets/index-abc.js',
      { body: PAGE },
      "FAIL  website: /assets/index-abc.js isn't a script",
    ],
    [
      'an old website',
      '/assets/index-abc.js',
      { type: 'text/javascript', body: 'const v="0.1.9/be998f8"' },
      "FAIL  website: the website isn't on dc0da77",
    ],
    [
      'an old API',
      '/api/v1/health',
      { type: JSON_TYPE, body: '{"status":"ok","commit":"be998f8"}' },
      'FAIL  API: the API is on be998f8, not dc0da77',
    ],
    [
      'an API that reports no commit',
      '/api/v1/health',
      { type: JSON_TYPE, body: '{"status":"ok"}' },
      'FAIL  API: the API is on an unknown commit, not dc0da77',
    ],
    [
      'an API that can’t reach the database',
      '/api/v1/health',
      { status: 503, type: JSON_TYPE, body: '{"error":"Try again"}' },
      'FAIL  API: /api/v1/health answered 503',
    ],
    [
      'an API answered with the page',
      '/api/v1/entries',
      { body: PAGE },
      "FAIL  entries: /api/v1/entries didn't answer with JSON",
    ],
    [
      'a demo with no entries',
      '/api/v1/entries',
      { type: JSON_TYPE, body: '[]' },
      'FAIL  entries: there are no entries to show',
    ],
    [
      'a demo that isn’t locked',
      '/api/v1/me',
      { type: JSON_TYPE, body: '{"user":null,"readOnly":false}' },
      "FAIL  read-only: the site isn't read-only",
    ],
  ]

  it.each(broken)('fails %s', async (_name, path, answer, line) => {
    const site = { ...answers(), [path]: answer }
    const { passed, failed } = await run((asked) => site[asked])

    expect(failed).toEqual([line])
    expect(passed).toBe(false)
  })

  it('waits for an API that is still on its old code', async () => {
    const site = answers()
    let asked = 0
    const { passed, lines } = await run(
      (path) => {
        if (path === '/api/v1/health' && ++asked < 3) {
          return { type: JSON_TYPE, body: '{"status":"ok","commit":"be998f8"}' }
        }
        return site[path]
      },
      { waitMs: 10_000 },
    )

    expect(passed).toBe(true)
    expect(asked).toBe(3)
    expect(lines.filter((line) => line.startsWith('wait')).length).toBe(2)
  })

  it('doesn’t ask for entries, the lock or a commit unless told to', async () => {
    const site: Record<string, Answer> = {
      ...answers(),
      '/api/v1/health': { type: JSON_TYPE, body: '{"status":"ok","commit":null}' },
      '/api/v1/entries': { type: JSON_TYPE, body: '[]' },
      '/api/v1/me': { type: JSON_TYPE, body: '{"user":null,"readOnly":false}' },
    }
    const { passed, lines } = await run((path) => site[path], { commit: undefined, demo: false })

    expect(passed).toBe(true)
    expect(lines).toEqual(['ok    website', 'ok    missing page', 'ok    API', 'ok    entries'])
  })
})

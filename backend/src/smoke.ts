// Checks that a deployed site is up: the website's page and script, the API, and the database. Run
// from the command line by smoke-test.ts. It only reads, as any visitor could, and needs no
// packages, so CI can run it without installing any.

export interface SmokeOptions {
  // The site's address, such as https://protoeln.org
  site: string
  // The commit that should have been deployed. After a deploy, the API can stay on its old code for
  // some minutes, so both it and the website are asked again until they are on this one.
  commit?: string
  // The site is a public, read-only demo, so it must be locked and have entries to show
  demo?: boolean
  // How long to go on asking for the commit, and how long to wait between tries
  waitMs?: number
  everyMs?: number
  log?: (line: string) => void
}

const REQUEST_LIMIT_MS = 20_000

async function get(site: string, path: string) {
  const response = await fetch(new URL(path, site), {
    signal: AbortSignal.timeout(REQUEST_LIMIT_MS),
  })
  const body = await response.text()
  if (response.status !== 200) throw new Error(`${path} answered ${response.status}`)
  return { response, body }
}

async function getJson(site: string, path: string): Promise<unknown> {
  const { body } = await get(site, path)
  try {
    return JSON.parse(body)
  } catch {
    throw new Error(`${path} didn't answer with JSON`)
  }
}

// The page, with its security policy, and the script that draws it. The site answers any unknown
// address with the page itself, so a missing script shows only by its type.
async function checkWebsite(site: string, commit?: string) {
  const { response, body } = await get(site, '/')
  if (!body.includes('id="app"')) throw new Error("/ isn't ProtoELN's page")
  if (!response.headers.get('Content-Security-Policy')) {
    throw new Error('/ has no Content-Security-Policy')
  }
  const script = /<script[^>]* src="(\/assets\/[^"]+\.js)"/.exec(body)?.[1]
  if (script === undefined) throw new Error('/ names no script in /assets')
  const code = await get(site, script)
  if (!/javascript/.test(code.response.headers.get('Content-Type') ?? '')) {
    throw new Error(`${script} isn't a script`)
  }
  // The footer's version is written into the script when the website is built
  if (commit !== undefined && !code.body.includes(commit)) {
    throw new Error(`the website isn't on ${commit}`)
  }
}

// Where the API runs on Cloudflare, it answers only once it's connected to the database
async function checkHealth(site: string, commit?: string) {
  const health = (await getJson(site, '/api/v1/health')) as { status?: string; commit?: string }
  if (health.status !== 'ok') throw new Error(`/api/v1/health says ${JSON.stringify(health)}`)
  if (commit !== undefined && health.commit !== commit) {
    throw new Error(`the API is on ${health.commit ?? 'an unknown commit'}, not ${commit}`)
  }
}

async function checkEntries(site: string, demo: boolean) {
  const entries = await getJson(site, '/api/v1/entries')
  if (!Array.isArray(entries)) throw new Error("/api/v1/entries isn't a list")
  if (demo && entries.length === 0) throw new Error('there are no entries to show')
}

async function checkLocked(site: string) {
  const me = (await getJson(site, '/api/v1/me')) as { readOnly?: boolean }
  if (me.readOnly !== true) throw new Error("the site isn't read-only")
}

function reasonFor(error: unknown) {
  if (!(error instanceof Error)) return String(error)
  // fetch says only "fetch failed", with the reason (such as a refused connection) as its cause
  return error.cause instanceof Error ? `${error.message}: ${error.cause.message}` : error.message
}

// Whether every check passed. Each one is logged.
export async function smokeTest(options: SmokeOptions): Promise<boolean> {
  const { site, demo = false, waitMs = 600_000, everyMs = 20_000, log = console.log } = options
  const commit = options.commit?.slice(0, 7)
  const deadline = Date.now() + (commit === undefined ? 0 : waitMs)

  async function passes(name: string, check: () => Promise<void>) {
    for (;;) {
      try {
        await check()
        log(`ok    ${name}`)
        return true
      } catch (error) {
        if (Date.now() + everyMs > deadline) {
          log(`FAIL  ${name}: ${reasonFor(error)}`)
          return false
        }
        log(`wait  ${name}: ${reasonFor(error)}`)
        await new Promise((resolve) => setTimeout(resolve, everyMs))
      }
    }
  }

  const results = [
    await passes('website', () => checkWebsite(site, commit)),
    await passes('API', () => checkHealth(site, commit)),
    await passes('entries', () => checkEntries(site, demo)),
  ]
  if (demo) results.push(await passes('read-only', () => checkLocked(site)))
  return results.every((passed) => passed)
}

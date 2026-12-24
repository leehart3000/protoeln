import { parseArgs } from 'node:util'

import { smokeTest } from './smoke.ts'

// Checks a deployed site (see smoke.ts, and "Releasing" in docs/deployment.md):
//
//   node backend/src/smoke-test.ts https://protoeln.org [COMMIT] [--demo]
//
// With a commit, it waits up to 10 minutes for the site to be on it.

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: { demo: { type: 'boolean', default: false } },
})
const [site, commit] = positionals
if (
  site === undefined ||
  !/^https?:\/\//.test(site) ||
  (commit !== undefined && !/^[0-9a-f]{7,40}$/.test(commit))
) {
  console.error('Usage: smoke-test.ts https://SITE [COMMIT] [--demo]')
  process.exit(1)
}

const passed = await smokeTest({ site, commit, demo: values.demo })
console.log(passed ? `ALL OK: ${site}` : `FAILED: ${site}`)
process.exitCode = passed ? 0 : 1

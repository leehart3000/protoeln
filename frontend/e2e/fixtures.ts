import { expect, test as base, type Request } from '@playwright/test'

export { expect }

// Every test also fails if the browser reports an error, whatever the test itself looks at
export const test = base.extend<{ missingAddress: string | null }>({
  // An address a test expects to be answered 404, such as '/no-such-page' (set with test.use).
  // Only a 404 from exactly that address is let off, here and in the console.
  missingAddress: [null, { option: true }],

  context: async ({ context, baseURL, missingAddress }, use) => {
    const missing = missingAddress === null ? null : new URL(missingAddress, baseURL).href
    const errors: string[] = []
    const pending = new Set<Request>()

    context.on('weberror', (webError) => {
      errors.push(`Uncaught error: ${webError.error().message}`)
    })
    // Includes anything the security policy blocks
    context.on('console', (message) => {
      // Chromium reports an answer of 404 in the console too
      const expected =
        message.location().url === missing && /Failed to load resource.*404/.test(message.text())
      if (message.type() === 'error' && !expected) {
        errors.push(`Console error: ${message.text()}`)
      }
    })
    context.on('request', (request) => pending.add(request))
    context.on('requestfinished', (request) => pending.delete(request))
    context.on('requestfailed', (request) => {
      pending.delete(request)
      errors.push(`Request failed: ${request.url()} (${request.failure()?.errorText})`)
    })
    context.on('response', (response) => {
      const expected = response.status() === 404 && response.url() === missing
      if (response.status() >= 400 && !expected) {
        errors.push(`Answered ${response.status()}: ${response.url()}`)
      }
    })

    await use(context)

    // A test can pass before the page has all its answers, so wait for them: one may be an error
    await expect.poll(() => pending.size, { message: 'requests still waiting' }).toBe(0)
    expect(errors, 'errors reported by the browser').toEqual([])
  },
})

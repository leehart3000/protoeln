import { expect, test as base, type Request } from '@playwright/test'

export { expect }

// Every test also fails if the browser reports an error, whatever the test itself looks at
export const test = base.extend({
  context: async ({ context }, use) => {
    const errors: string[] = []
    const pending = new Set<Request>()

    context.on('weberror', (webError) => {
      errors.push(`Uncaught error: ${webError.error().message}`)
    })
    // Includes anything the security policy blocks
    context.on('console', (message) => {
      if (message.type() === 'error') errors.push(`Console error: ${message.text()}`)
    })
    context.on('request', (request) => pending.add(request))
    context.on('requestfinished', (request) => pending.delete(request))
    context.on('requestfailed', (request) => {
      pending.delete(request)
      errors.push(`Request failed: ${request.url()} (${request.failure()?.errorText})`)
    })
    context.on('response', (response) => {
      if (response.status() >= 400) errors.push(`Answered ${response.status()}: ${response.url()}`)
    })

    await use(context)

    // A test can pass before the page has all its answers, so wait for them: one may be an error
    await expect.poll(() => pending.size, { message: 'requests still waiting' }).toBe(0)
    expect(errors, 'errors reported by the browser').toEqual([])
  },
})

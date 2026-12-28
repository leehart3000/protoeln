import { describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'

import { isPageAddress, PAGE_ADDRESSES } from '../../../backend/src/http/page-addresses.ts'
import NotFoundPage from '../pages/NotFoundPage.vue'
import { routes } from '../router'

// The deployed site answers 404 to an address that isn't in the backend's list, so the list has
// to agree with the router

const router = createRouter({ history: createMemoryHistory(), routes })
const pages = routes.filter((route) => route.component !== NotFoundPage).map((route) => route.path)

const hasPage = (path: string) =>
  router.resolve(path).matched[0]?.components?.default !== NotFoundPage

describe('the list of page addresses', () => {
  it.each(pages)('includes an address made from %s', (path) => {
    expect(isPageAddress(path.replace(/:\w+/g, 'x'))).toBe(true)
  })

  it('has no address without a route', () => {
    expect(PAGE_ADDRESSES.filter((address) => !pages.includes(address))).toEqual([])
  })

  // "//" is left out: the router reads it as the home page, with a warning, but the list allows
  // one slash at the end of an address, not two
  it.each([
    '/',
    '/Entries',
    '/ENTRIES/eln-2026-0001',
    '/Projects/DEMO/EDIT',
    '/entries/',
    '/entries//',
    '/entries/x/',
    '/entries/x//',
    '/projects//edit',
    '/entries/x/versions',
    '/entries/x/versions/1',
    '/entries/x/versions/1/y',
    '/projects/x/notebooks',
    '/no-such-page',
    '/wp-login.php',
    '/entries.html',
    '/index.html',
    '/api',
    '/%65ntries',
    '/entries%2F',
    '/entries/a%2Fb',
    '/entries/caf%C3%A9',
    '/entries/a%20b',
    '/entries/%',
    '/entries/%E0%A4%A',
  ])('agrees with the router about %s', (path) => {
    // The router warns about an address it can't decode
    vi.spyOn(console, 'warn').mockImplementation(() => {})

    expect(isPageAddress(path)).toBe(hasPage(path))

    vi.restoreAllMocks()
  })
})

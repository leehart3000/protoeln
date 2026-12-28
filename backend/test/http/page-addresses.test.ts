import { describe, expect, it } from 'vitest'

import { isPageAddress, PAGE_ADDRESSES } from '../../src/http/page-addresses.ts'

// That the list agrees with the website's router is checked in frontend/

describe('the addresses of the website’s pages', () => {
  it.each(PAGE_ADDRESSES)('include one made from %s', (address) => {
    expect(isPageAddress(address.replace(/:\w+/g, 'x'))).toBe(true)
  })

  it.each(['/Entries', '/entries/', '/PROJECTS/demo/Edit', '/entries/%2F', '/entries/%'])(
    'include %s',
    (path) => {
      expect(isPageAddress(path)).toBe(true)
    },
  )

  it.each([
    '//',
    '/entries//',
    '/projects//edit',
    '/entries/a/versions',
    '/entries/a/versions/1/x',
    '/entries.html',
    '/%65ntries',
    '/wp-login.php',
    '/no-such-page',
    '/api',
  ])('leave out %s', (path) => {
    expect(isPageAddress(path)).toBe(false)
  })
})

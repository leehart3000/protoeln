// Which addresses are pages of the website, so that any other can be answered with a 404 (see
// worker-pages.ts). These are the patterns of `routes` in frontend/src/router/index.ts, without
// the last one, which shows "Page not found"; a test there checks that the two agree.
//
// It imports nothing, as the Worker, the browser tests' server and that test all use it.

export const PAGE_ADDRESSES = [
  '/',
  '/projects',
  '/projects/new',
  '/projects/:code',
  '/projects/:code/edit',
  '/projects/:code/notebooks/new',
  '/notebooks',
  '/notebooks/:id',
  '/notebooks/:id/edit',
  '/notebooks/:id/entries/new',
  '/entries',
  '/entries/:code',
  '/entries/:code/versions/:number',
  '/profile',
  '/about',
  '/privacy',
]

// Matched as Vue Router usually does: letter case doesn't matter in the fixed parts, one slash
// at the end is allowed, and a `:name` is one or more characters other than "/"
const patterns = PAGE_ADDRESSES.map((address) => {
  // The home page is just the slash that is allowed at the end of any address
  const fixed = address === '/' ? '' : address
  return new RegExp(`^${fixed.replace(/:\w+/g, '[^/]+')}/?$`, 'i')
})

// Whether the path (as it comes, not decoded) is a page's address
export function isPageAddress(pathname: string): boolean {
  return patterns.some((pattern) => pattern.test(pathname))
}

import { toValue, watchEffect, type MaybeRefOrGetter } from 'vue'

import { SITE } from './site'

// The browser's title, which names tabs, bookmarks, history and search results, and whether
// search engines are asked not to list the page, as it shows that there's nothing there. Every
// page calls one of these, or it would keep those of the page before it.

// Both are set together, so that a page can't set one and forget the other
function setHead(title: string, missing = false) {
  document.title = title
  const tag = document.head.querySelector('meta[name="robots"]')
  if (!missing) {
    tag?.remove()
  } else if (!tag) {
    const added = document.createElement('meta')
    added.name = 'robots'
    added.content = 'noindex'
    document.head.append(added)
  }
}

const withSiteName = (title: string | null) => (title === null ? 'ProtoELN' : `${title} | ProtoELN`)

// The heading for a record that isn't there, which is also its title
export function notFoundHeading(what: string) {
  return `${what.charAt(0).toUpperCase()}${what.slice(1)} not found`
}

// "<title> | ProtoELN", kept up to date as the title changes, or just "ProtoELN" without one
export function usePageTitle(title: MaybeRefOrGetter<string | null>) {
  watchEffect(() => setHead(withSiteName(toValue(title))))
}

// For an address with no page
export function useNotFoundTitle(what: string) {
  setHead(withSiteName(notFoundHeading(what)), true)
}

// The home page's title is the whole site's, as in index.html and the link preview
export function useHomeTitle() {
  setHead(SITE.preview.title)
}

// For a page about a record, in step with what QueryStatus shows: nothing of its own while the
// record loads or if it can't be loaded, and "… not found" if it isn't there (or is private)
export function useRecordTitle<T>(
  what: string,
  query: {
    data: { value: T | null | undefined }
    isPending: { value: boolean }
    isError: { value: boolean }
  },
  title: (record: T) => string,
) {
  watchEffect(() => {
    const loaded = !query.isPending.value && !query.isError.value
    const record = loaded ? query.data.value : undefined
    if (record === null) setHead(withSiteName(notFoundHeading(what)), true)
    else setHead(withSiteName(record === undefined ? null : title(record)))
  })
}

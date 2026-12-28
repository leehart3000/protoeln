import { toValue, watchEffect, type MaybeRefOrGetter } from 'vue'

import { SITE } from './site'

// The browser's title, which names tabs, bookmarks, history and search results. Every page calls
// one of these, or it would keep the title of the page before it.

// The heading for a record that isn't there, which is also its title
export function notFoundHeading(what: string) {
  return `${what.charAt(0).toUpperCase()}${what.slice(1)} not found`
}

// "<title> | ProtoELN", kept up to date as the title changes, or just "ProtoELN" without one
export function usePageTitle(title: MaybeRefOrGetter<string | null>) {
  watchEffect(() => {
    const value = toValue(title)
    document.title = value === null ? 'ProtoELN' : `${value} | ProtoELN`
  })
}

// The home page's title is the whole site's, as in index.html and the link preview
export function useHomeTitle() {
  document.title = SITE.preview.title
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
  usePageTitle(() => {
    if (query.isPending.value || query.isError.value) return null
    const record = query.data.value
    if (record === null) return notFoundHeading(what)
    return record === undefined ? null : title(record)
  })
}

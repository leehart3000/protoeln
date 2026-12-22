import type { EntryKind, EntryStatus, EntrySummary, ProjectRole } from './api'

// A date, as in "3 November 2026" (as in ProtoLIMS)
export function formatDate(value: string) {
  return new Date(value).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })
}

// A calendar date given as YYYY-MM-DD, as in "19 July 2017", the same wherever the reader is
export function formatDay(value: string) {
  return new Date(`${value}T00:00:00Z`).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  })
}

// A file size, as in "8 bytes", "41 kB" or "2.3 MB" (in thousands, as file managers show)
export function formatSize(bytes: number) {
  if (bytes < 1000) return `${bytes} bytes`
  if (bytes < 1_000_000) return `${Math.round(bytes / 1000)} kB`
  return `${(bytes / 1_000_000).toFixed(1)} MB`
}

// A date and time, as in "3 Nov 2026, 18:22" (as in ProtoLIMS)
export function formatDateTime(value: string) {
  return new Date(value).toLocaleString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

export const KIND_LABELS: Record<EntryKind, string> = {
  experiment: 'Experiment',
  protocol: 'Protocol',
  note: 'Note',
}

export const STATUS_LABELS: Record<EntryStatus, string> = {
  draft: 'Draft',
  in_review: 'In review',
  changes_requested: 'Changes requested',
  approved: 'Approved',
  signed: 'Signed',
  witnessed: 'Witnessed',
}

// An entry's status. An imported entry was published elsewhere, so it isn't called a draft.
export function statusLabel(entry: Pick<EntrySummary, 'status' | 'originalAuthors'>) {
  return entry.originalAuthors && entry.status === 'draft'
    ? 'Imported'
    : STATUS_LABELS[entry.status]
}

// Who wrote an entry, for lists: an imported entry's original authors (the first, if there are
// more than three; its page names them all), never whoever imported it
export function writtenBy(entry: Pick<EntrySummary, 'author' | 'originalAuthors'>) {
  const authors = entry.originalAuthors
  if (!authors) return entry.author.name
  if (authors.length === 0) return 'Not recorded'
  return authors.length > 3 ? `${authors[0]} and ${authors.length - 1} others` : authors.join('; ')
}

export const ROLE_LABELS: Record<ProjectRole, string> = {
  admin: 'Admin',
  contributor: 'Contributor',
  viewer: 'Viewer',
}

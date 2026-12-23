import { createHash } from 'node:crypto'

import { canonicalJson } from './canonical-json.ts'

// Everything about an entry version that its hash covers. Including the previous version's hash
// chains the versions together: a version changed and given a new hash no longer matches the
// previousHash recorded in the version after it. The hashes are kept with the versions, so
// someone who can edit the database could recalculate all of them.
export interface VersionHashInput {
  entryId: string
  number: number
  title: string
  contentFormat: string
  content: unknown
  note: string
  createdBy: string
  createdAt: string
  previousHash: string | null
}

export function versionHash(input: VersionHashInput): string {
  return createHash('sha256').update(canonicalJson(input)).digest('hex')
}

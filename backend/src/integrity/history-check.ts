import mongoose from 'mongoose'
import {
  checkDocument,
  fileIdsOf,
  linkedEntryCodes,
  toMarkdown,
  toPlainText,
  type DocNode,
} from '@protoeln/content'

import { versionHash, type VersionHashInput } from './version-hash.ts'

// What can be found wrong with an entry's stored versions: ones that are missing or extra, that
// don't match their fingerprints or aren't chained to the one before, or whose copies don't match
// their content. It can't find every change made directly in the database, as whoever makes one
// could also change what the versions are checked against.

// A version as read from the database. Nothing about it is taken on trust, as it may have been
// changed there.
export type StoredVersion = Record<string, unknown>

function isVersionNumber(value: unknown): value is number {
  return Number.isSafeInteger(value) && (value as number) >= 1
}

// "Version 3 is", "Versions 2 and 3 are" or "Versions 2 to 5 are"
function versionsAre(first: number, last: number) {
  if (first === last) return `Version ${first} is`
  return `Versions ${first} ${last === first + 1 ? 'and' : 'to'} ${last} are`
}

function fingerprintProblem(entryId: string, number: number, version: StoredVersion) {
  const { createdAt, createdBy } = version
  const cannot = `Version ${number}'s fingerprint can't be checked:`
  if (!(createdAt instanceof Date) || Number.isNaN(createdAt.getTime())) {
    return `${cannot} its date is missing or not valid`
  }
  if (!(createdBy instanceof mongoose.Types.ObjectId)) {
    return `${cannot} who made it is missing or not valid`
  }
  try {
    const expected = versionHash({
      entryId,
      number,
      title: version.title,
      contentFormat: version.contentFormat,
      content: version.content,
      note: version.note,
      createdBy: createdBy.toHexString(),
      createdAt: createdAt.toISOString(),
      previousHash: version.previousHash ?? null,
    } as VersionHashInput)
    return version.hash === expected ? null : `Version ${number} doesn't match its fingerprint`
  } catch {
    return `${cannot} it holds a value that isn't valid`
  }
}

// The copies made from the content when the version was (see createVersion). Versions made before
// the lists were kept don't have them.
function copiesProblem(number: number, version: StoredVersion) {
  const cannot = `Version ${number}'s copies can't be checked: its content isn't valid`
  try {
    if (checkDocument(version.content).length > 0) return cannot
    const content = version.content as DocNode
    const same = (stored: unknown, expected: unknown) =>
      JSON.stringify(stored) === JSON.stringify(expected)
    const differing = [
      ['plain text', same(version.text ?? '', toPlainText(content))],
      ['Markdown', same(version.markdown ?? '', toMarkdown(content))],
      ['files', same(version.files ?? [], fileIdsOf(content))],
      ['linked entries', same(version.linkedEntries ?? [], linkedEntryCodes(content))],
    ].flatMap(([name, matches]) => (matches ? [] : [name]))
    return differing.length === 0
      ? null
      : `Version ${number} has copies that don't match its content: ${differing.join(', ')}`
  } catch {
    return cannot
  }
}

export function historyProblems({
  entryId,
  latestVersion,
  versions,
}: {
  entryId: string
  latestVersion: unknown
  versions: StoredVersion[]
}): string[] {
  const problems: string[] = []

  // The number of versions the entry counts, or null if it can't be told
  const latest =
    Number.isSafeInteger(latestVersion) && (latestVersion as number) >= 0
      ? (latestVersion as number)
      : null
  if (latest === null) {
    problems.push(
      "The entry's latest version number isn't valid, so the newest versions could be missing",
    )
  }

  const byNumber = new Map<number, StoredVersion[]>()
  let unnumbered = 0
  for (const version of versions) {
    const { number } = version
    if (isVersionNumber(number)) {
      byNumber.set(number, [...(byNumber.get(number) ?? []), version])
    } else {
      unnumbered += 1
    }
  }
  if (unnumbered === 1) {
    problems.push("A stored version has no valid number, so it can't be checked")
  } else if (unnumbered > 1) {
    problems.push(`${unnumbered} stored versions have no valid number, so they can't be checked`)
  }

  // Missing and extra versions are found from the gaps between the stored numbers, never by
  // counting up to latestVersion, which could have been changed to something huge
  const limit = latest ?? Number.POSITIVE_INFINITY
  let next = 1
  for (const number of [...byNumber.keys()].sort((a, b) => a - b)) {
    if (number > next && next <= limit) {
      problems.push(`${versionsAre(next, Math.min(number - 1, limit))} missing`)
    }
    // A run of extra versions is reported once, at its first
    if (number > limit && (number === limit + 1 || !byNumber.has(number - 1))) {
      let last = number
      while (byNumber.has(last + 1)) last += 1
      problems.push(
        latest === 0
          ? `${versionsAre(number, last)} stored, but the entry says it has no versions`
          : `${versionsAre(number, last)} stored, but the entry's latest version is ${latest}`,
      )
    }
    const copies = byNumber.get(number)!
    if (copies.length > 1) problems.push(`Version ${number} is stored more than once`)

    for (const version of copies) {
      const before = byNumber.get(number - 1)
      const previousHash = version.previousHash ?? null
      if (number === 1 && previousHash !== null) {
        problems.push('Version 1 has the fingerprint of a version before it, but it is the first')
      }
      // When the version before is missing, that is all there is to say about the chain
      const chained = before?.some(
        ({ hash }) => typeof previousHash === 'string' && hash === previousHash,
      )
      if (chained === false) {
        problems.push(`Version ${number} is not chained to the version before it`)
      }
      for (const problem of [
        fingerprintProblem(entryId, number, version),
        copiesProblem(number, version),
      ]) {
        if (problem !== null) problems.push(problem)
      }
    }
    next = number + 1
  }
  if (latest !== null && next <= latest) {
    problems.push(`${versionsAre(next, latest)} missing`)
  }

  return [...new Set(problems)]
}

import mongoose from 'mongoose'
import { afterAll, afterEach, beforeAll, describe, expect, inject, it, vi } from 'vitest'

import { createEntry, createVersion, saveDraft, verifyVersions } from '../../src/data/entries.ts'
import { EntryChangeModel } from '../../src/data/models/entry-change.ts'
import { EntryVersionModel } from '../../src/data/models/entry-version.ts'
import { EntryModel } from '../../src/data/models/entry.ts'
import { ConflictError, ForbiddenError, InvalidError } from '../../src/errors.ts'
import { applyJsonPatch } from '../../src/integrity/json-patch.ts'
import { versionHash } from '../../src/integrity/version-hash.ts'
import { clearDatabase, startDatabase, stopDatabase } from '../database.ts'

beforeAll(startDatabase)
afterEach(clearDatabase)
afterAll(stopDatabase)

const notebookId = new mongoose.Types.ObjectId()
const author = new mongoose.Types.ObjectId()
const someoneElse = new mongoose.Types.ObjectId()

function paragraph(text: string) {
  return { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] }
}

async function newEntry() {
  return createEntry({ notebookId, authorId: author, kind: 'experiment', title: 'Western blot' })
}

async function save(entryId: mongoose.Types.ObjectId, title: string, text: string) {
  const current = await EntryModel.findById(entryId).orFail()
  return saveDraft({
    entryId,
    userId: author,
    basedOn: current.updatedAt,
    title,
    content: paragraph(text),
  })
}

async function entryWithVersions(count: number) {
  const entry = await newEntry()
  for (let number = 1; number <= count; number += 1) {
    await createVersion({ entryId: entry._id, userId: author })
  }
  return entry
}

// These go around Mongoose (and its write-once rule), as someone with database access could
async function change(entryId: mongoose.Types.ObjectId, number: number, fields: object) {
  await EntryVersionModel.collection.updateOne({ entryId, number }, { $set: fields })
}

async function remove(entryId: mongoose.Types.ObjectId, number: number) {
  await EntryVersionModel.collection.deleteOne({ entryId, number })
}

// Gives a version the hash that matches what it now holds, and returns it
async function rehash(
  entryId: mongoose.Types.ObjectId,
  number: number,
  previousHash: string | null,
) {
  const version = await EntryVersionModel.findOne({ entryId, number }).orFail().lean()
  const hash = versionHash({
    entryId: entryId.toHexString(),
    number,
    title: version.title,
    contentFormat: version.contentFormat,
    content: version.content,
    note: version.note,
    createdBy: version.createdBy.toHexString(),
    createdAt: version.createdAt.toISOString(),
    previousHash,
  })
  await change(entryId, number, { previousHash, hash })
  return hash
}

describe('createEntry', () => {
  it('creates an empty draft with the next entry code', async () => {
    const first = await newEntry()
    const second = await newEntry()

    expect(first.code).toMatch(/^ELN-\d{4}-0001$/)
    expect(second.code).toMatch(/^ELN-\d{4}-0002$/)
    expect(first.status).toBe('draft')
  })

  it('refuses content that is not in the content format', async () => {
    await expect(
      createEntry({
        notebookId,
        authorId: author,
        kind: 'note',
        title: 'T',
        content: { type: 'x' },
      }),
    ).rejects.toThrow(InvalidError)
  })
})

describe('saveDraft', () => {
  it('saves the draft, keeps a plain-text copy, and records exactly what changed', async () => {
    const entry = await newEntry()

    const { changed } = await save(entry._id, 'Western blot (repeat)', 'Lysates were run.')

    const saved = await EntryModel.findById(entry._id).orFail()
    expect(changed).toBe(true)
    expect(saved.title).toBe('Western blot (repeat)')
    expect(saved.text).toBe('Lysates were run.')

    const [change] = await EntryChangeModel.find({ entryId: entry._id }).lean()
    const before = { title: 'Western blot', content: { type: 'doc', content: [] } }
    expect(change?.userId.toHexString()).toBe(author.toHexString())
    expect(applyJsonPatch(before, change?.diff as never)).toEqual({
      title: 'Western blot (repeat)',
      content: paragraph('Lysates were run.'),
    })
  })

  it('records nothing when nothing changed', async () => {
    const entry = await newEntry()

    const { changed } = await saveDraft({
      entryId: entry._id,
      userId: author,
      basedOn: entry.updatedAt,
      title: 'Western blot',
      content: { type: 'doc', content: [] },
    })

    expect(changed).toBe(false)
    expect(await EntryChangeModel.countDocuments()).toBe(0)
  })

  it('refuses a save based on an out-of-date draft, rather than overwriting', async () => {
    const entry = await newEntry()
    await save(entry._id, 'Saved by a co-author', 'First')

    await expect(
      saveDraft({
        entryId: entry._id,
        userId: author,
        basedOn: entry.updatedAt,
        title: 'Saved without seeing that',
        content: paragraph('Second'),
      }),
    ).rejects.toThrow(ConflictError)
  })

  it('lets only the author and co-authors save', async () => {
    const entry = await newEntry()

    await expect(
      saveDraft({
        entryId: entry._id,
        userId: someoneElse,
        basedOn: entry.updatedAt,
        title: 'T',
        content: paragraph('x'),
      }),
    ).rejects.toThrow(ForbiddenError)
  })

  it('refuses changes to a signed entry', async () => {
    const entry = await newEntry()
    await EntryModel.updateOne({ _id: entry._id }, { status: 'signed' })

    await expect(save(entry._id, 'T', 'x')).rejects.toThrow(/signed/)
  })

  it('refuses invalid content without saving anything', async () => {
    const entry = await newEntry()

    await expect(
      saveDraft({
        entryId: entry._id,
        userId: author,
        basedOn: entry.updatedAt,
        title: 'T',
        content: { type: 'doc', content: [{ type: 'heading', attrs: { level: 9 } }] },
      }),
    ).rejects.toThrow(InvalidError)
    expect(await EntryChangeModel.countDocuments()).toBe(0)
  })
})

describe('createVersion', () => {
  it('makes numbered snapshots with plain-text and Markdown copies, chained by hash', async () => {
    const entry = await newEntry()
    await save(entry._id, 'Western blot', 'Lysates were *run*.')

    const first = await createVersion({ entryId: entry._id, userId: author, note: 'First draft' })
    await save(entry._id, 'Western blot', 'Lysates were run twice.')
    const second = await createVersion({ entryId: entry._id, userId: author })

    expect(first?.number).toBe(1)
    expect(first?.previousHash).toBeNull()
    expect(first?.text).toBe('Lysates were *run*.')
    expect(first?.markdown).toBe('Lysates were \\*run\\*.')
    expect(first?.note).toBe('First draft')
    expect(second?.number).toBe(2)
    expect(second?.previousHash).toBe(first?.hash)

    const updated = await EntryModel.findById(entry._id).orFail()
    expect(updated.latestVersion).toBe(2)
    expect(await verifyVersions(entry._id)).toEqual([])
  })

  it('lets only the author and co-authors create versions', async () => {
    const entry = await newEntry()

    await expect(createVersion({ entryId: entry._id, userId: someoneElse })).rejects.toThrow(
      ForbiddenError,
    )
  })
})

describe('verifyVersions', () => {
  it('detects a version changed directly in the database, bypassing the app', async () => {
    const entry = await newEntry()
    await createVersion({ entryId: entry._id, userId: author })
    await createVersion({ entryId: entry._id, userId: author })

    // Go around Mongoose (and its write-once rule), as someone with database access could
    await EntryVersionModel.collection.updateOne(
      { entryId: entry._id, number: 1 },
      { $set: { title: 'Quietly changed' } },
    )

    expect(await verifyVersions(entry._id)).toEqual(["Version 1 doesn't match its fingerprint"])
  })

  it('reports a deleted newest version', async () => {
    const entry = await entryWithVersions(3)
    await remove(entry._id, 3)

    expect(await verifyVersions(entry._id)).toEqual(['Version 3 is missing'])
  })

  it('reports every version being deleted, as one problem', async () => {
    const entry = await entryWithVersions(3)
    await EntryVersionModel.collection.deleteMany({ entryId: entry._id })

    expect(await verifyVersions(entry._id)).toEqual(['Versions 1 to 3 are missing'])
  })

  it('reports only that the first version is missing when it is deleted', async () => {
    const entry = await entryWithVersions(3)
    await remove(entry._id, 1)

    expect(await verifyVersions(entry._id)).toEqual(['Version 1 is missing'])
  })

  it('names each run of missing versions', async () => {
    const entry = await entryWithVersions(5)
    await remove(entry._id, 2)
    await remove(entry._id, 3)
    await remove(entry._id, 5)

    expect(await verifyVersions(entry._id)).toEqual([
      'Versions 2 and 3 are missing',
      'Version 5 is missing',
    ])
  })

  it('reports versions numbered above the latest one', async () => {
    const entry = await entryWithVersions(3)
    await EntryModel.collection.updateOne({ _id: entry._id }, { $set: { latestVersion: 1 } })

    expect(await verifyVersions(entry._id)).toEqual([
      "Versions 2 and 3 are stored, but the entry's latest version is 1",
    ])

    await EntryModel.collection.updateOne({ _id: entry._id }, { $set: { latestVersion: 0 } })

    expect(await verifyVersions(entry._id)).toEqual([
      'Versions 1 to 3 are stored, but the entry says it has no versions',
    ])
  })

  it('reports a broken chain', async () => {
    const entry = await entryWithVersions(2)
    // Version 1 is changed and given a new hash, so only the chain gives it away
    await change(entry._id, 1, { title: 'Quietly changed' })
    await rehash(entry._id, 1, null)

    expect(await verifyVersions(entry._id)).toEqual([
      'Version 2 is not chained to the version before it',
    ])
  })

  it('reports a first version that claims to follow another', async () => {
    const entry = await entryWithVersions(1)
    await rehash(entry._id, 1, 'a'.repeat(64))

    expect(await verifyVersions(entry._id)).toEqual([
      'Version 1 has the fingerprint of a version before it, but it is the first',
    ])
  })

  it.each([
    ['plain text', { text: 'Something else' }],
    ['Markdown', { markdown: 'Something else' }],
    ['files', { files: ['a'.repeat(64)] }],
    ['linked entries', { linkedEntries: ['ELN-2026-0009'] }],
  ])('reports a copy of the %s that does not match the content', async (name, edit) => {
    const entry = await entryWithVersions(1)
    await change(entry._id, 1, edit)

    expect(await verifyVersions(entry._id)).toEqual([
      `Version 1 has copies that don't match its content: ${name}`,
    ])
  })

  it('accepts older versions, made before files and linked entries were kept', async () => {
    const entry = await entryWithVersions(2)
    await EntryVersionModel.collection.updateMany(
      { entryId: entry._id },
      { $unset: { files: '', linkedEntries: '' } },
    )

    expect(await verifyVersions(entry._id)).toEqual([])
  })

  it.each([
    [{ createdAt: null }, "fingerprint can't be checked: its date is missing or not valid"],
    [{ createdBy: 'me' }, "fingerprint can't be checked: who made it is missing or not valid"],
    [{ title: new Date(0) }, "fingerprint can't be checked: it holds a value that isn't valid"],
  ])('reports a version damaged with %j, and still checks the others', async (edit, problem) => {
    const entry = await entryWithVersions(2)
    await change(entry._id, 1, edit)
    await change(entry._id, 2, { note: 'Changed' })

    expect(await verifyVersions(entry._id)).toEqual([
      `Version 1's ${problem}`,
      "Version 2 doesn't match its fingerprint",
    ])
  })

  it('reports content that is not valid, without failing', async () => {
    const entry = await entryWithVersions(1)
    await change(entry._id, 1, { content: { type: 'doc', content: [{ type: '__proto__' }] } })

    expect(await verifyVersions(entry._id)).toEqual([
      "Version 1 doesn't match its fingerprint",
      "Version 1's copies can't be checked: its content isn't valid",
    ])
  })

  it('reports a very large latest version quickly, as one problem', async () => {
    const entry = await entryWithVersions(1)
    await EntryModel.collection.updateOne(
      { _id: entry._id },
      { $set: { latestVersion: 1_000_000_000_000 } },
    )

    expect(await verifyVersions(entry._id)).toEqual(['Versions 2 to 1000000000000 are missing'])
  })

  it.each([-1, 1.5, 'two', null])('reports a latest version of %j as not valid', async (value) => {
    const entry = await entryWithVersions(1)
    await EntryModel.collection.updateOne({ _id: entry._id }, { $set: { latestVersion: value } })

    expect(await verifyVersions(entry._id)).toEqual([
      "The entry's latest version number isn't valid, so the newest versions could be missing",
    ])
  })

  it('reports stored versions with no valid number', async () => {
    const entry = await entryWithVersions(2)
    await change(entry._id, 2, { number: 'two' })

    expect(await verifyVersions(entry._id)).toEqual([
      "A stored version has no valid number, so it can't be checked",
      'Version 2 is missing',
    ])

    await change(entry._id, 1, { number: 0 })

    expect(await verifyVersions(entry._id)).toEqual([
      "2 stored versions have no valid number, so they can't be checked",
      'Versions 1 and 2 are missing',
    ])
  })

  it('reports a number stored twice', async () => {
    const entry = await entryWithVersions(1)
    const stored = await EntryVersionModel.collection.findOne({ entryId: entry._id })
    const index = { entryId: 1, number: 1 } as const
    await EntryVersionModel.collection.dropIndex('entryId_1_number_1')
    try {
      await EntryVersionModel.collection.insertOne({
        ...stored,
        _id: new mongoose.Types.ObjectId(),
      })

      expect(await verifyVersions(entry._id)).toEqual(['Version 1 is stored more than once'])
    } finally {
      await EntryVersionModel.collection.deleteMany({})
      await EntryVersionModel.collection.createIndex(index, { unique: true })
    }
  })

  it('sees a version created while it runs in both of its reads, or in neither', async () => {
    const entry = await entryWithVersions(1)
    const exec = mongoose.Query.prototype.exec
    let created = false
    const spy = vi.spyOn(mongoose.Query.prototype, 'exec').mockImplementation(async function (
      this: mongoose.Query<unknown, unknown>,
    ) {
      const result: unknown = await exec.call(this)
      // Between the check's two reads, another version is made
      if (!created) {
        created = true
        await createVersion({ entryId: entry._id, userId: author })
      }
      return result
    })

    try {
      expect(await verifyVersions(entry._id)).toEqual([])
    } finally {
      spy.mockRestore()
    }
    expect(await EntryVersionModel.countDocuments()).toBe(2)
  })

  describe('with a database that is too slow', () => {
    const LIMIT = 300
    // Soon after the limit, with room for a busy machine
    const SOON = 1500
    const message = 'The history check took too long. Please try again in a moment.'

    // What's logged depends on where the signal stops the check. The driver treats any error
    // named TimeoutError, as the signal's is, as its own and replaces it, both while waiting for
    // a connection and while reading an answer.
    async function expectTimeout(entryId: mongoose.Types.ObjectId, errorName: string) {
      const logged = vi.spyOn(console, 'error').mockImplementation(() => {})
      const started = Date.now()
      try {
        await expect(verifyVersions(entryId, LIMIT)).rejects.toMatchObject({
          status: 503,
          message,
        })
        expect(Date.now() - started).toBeLessThan(SOON)
        expect(logged).toHaveBeenCalledWith(
          'The history check took too long:',
          expect.objectContaining({ name: errorName }),
        )
      } finally {
        logged.mockRestore()
      }
    }

    it('passes on an error that could be retried at once, without reading again', async () => {
      const entry = await entryWithVersions(1)
      const exec = mongoose.Query.prototype.exec
      const error = new mongoose.mongo.MongoError('Try the transaction again')
      error.addErrorLabel('TransientTransactionError')
      const spy = vi.spyOn(mongoose.Query.prototype, 'exec').mockImplementation(async function (
        this: mongoose.Query<unknown, unknown>,
      ) {
        await exec.call(this)
        throw error
      })

      try {
        // With the usual limit, so that a busy machine can't turn this into a timeout
        await expect(verifyVersions(entry._id)).rejects.toBe(error)
        expect(spy).toHaveBeenCalledTimes(1)
      } finally {
        spy.mockRestore()
      }
    })

    it('gives up while a read is under way', async () => {
      const entry = await entryWithVersions(1)
      const exec = mongoose.Query.prototype.exec
      const spy = vi.spyOn(mongoose.Query.prototype, 'exec').mockImplementation(async function (
        this: mongoose.Query<unknown, unknown>,
      ) {
        // Makes the database itself take a second over the read
        this.where({ $where: 'sleep(1000) || true' })
        return exec.call(this)
      })

      try {
        await expectTimeout(entry._id, 'MongoOperationTimeoutError')
      } finally {
        spy.mockRestore()
      }
      // The cancelled read closes its connection, so the next check needs another
      expect(await verifyVersions(entry._id)).toEqual([])
    })

    it('gives up when a read starts after the limit', async () => {
      const entry = await entryWithVersions(1)
      const exec = mongoose.Query.prototype.exec
      const spy = vi.spyOn(mongoose.Query.prototype, 'exec').mockImplementation(async function (
        this: mongoose.Query<unknown, unknown>,
      ) {
        await new Promise((resolve) => setTimeout(resolve, LIMIT * 2))
        return exec.call(this)
      })

      try {
        await expectTimeout(entry._id, 'TimeoutError')
      } finally {
        spy.mockRestore()
      }
    })

    it('counts the wait for a free connection', async () => {
      const entry = await entryWithVersions(1)
      const { name } = mongoose.connection
      await mongoose.disconnect()
      await mongoose.connect(inject('mongoUri'), { dbName: name, maxPoolSize: 1 })
      // A query that keeps the only connection busy for two seconds
      const busy = mongoose.connection
        .db!.collection('entries')
        .find({ $where: 'sleep(2000) || true' })
        .toArray()

      try {
        await new Promise((resolve) => setTimeout(resolve, 100))
        await expectTimeout(entry._id, 'MongoWaitQueueTimeoutError')
      } finally {
        await busy
        await mongoose.disconnect()
        await mongoose.connect(inject('mongoUri'), { dbName: name })
      }
    })
  })

  // The known limit: the fingerprints are kept in the same database as the versions, so whoever
  // can change one can recalculate the others. This is why the pages' wording is careful.
  it('does not find a version changed with every hash recalculated', async () => {
    const entry = await entryWithVersions(2)
    await change(entry._id, 1, { title: 'Rewritten' })
    const first = await rehash(entry._id, 1, null)
    await rehash(entry._id, 2, first)

    expect(await verifyVersions(entry._id)).toEqual([])
  })
})

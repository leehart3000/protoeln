import { describe, expect, it } from 'vitest'

import { readConfig } from '../src/config.ts'

describe('readConfig', () => {
  it('has development defaults, with sign-in off', () => {
    expect(readConfig({})).toEqual({
      commit: null,
      port: 3000,
      publicUrl: 'http://127.0.0.1:5174',
      mongodbUri: undefined,
      mongodbDatabase: 'protoeln',
      databaseIdleSeconds: null,
      orcid: null,
      sessionDays: 14,
      siteAdmins: [],
      readOnly: false,
      publicRead: false,
      files: null,
    })
  })

  it('reads every setting', () => {
    const config = readConfig({
      PORT: '8080',
      PROTOELN_PUBLIC_URL: 'https://protoeln.org/',
      PROTOELN_MONGODB_URI: 'mongodb+srv://example',
      PROTOELN_MONGODB_DATABASE: 'protoeln-dev',
      PROTOELN_ORCID_BASE_URL: 'https://orcid.org',
      PROTOELN_ORCID_CLIENT_ID: 'APP-1',
      PROTOELN_ORCID_CLIENT_SECRET: 'secret',
      PROTOELN_SESSION_DAYS: '7',
      PROTOELN_SITE_ADMINS: '0000-0002-1825-0097, 0000-0002-1694-233X',
      PROTOELN_READ_ONLY: 'true',
      PROTOELN_PUBLIC_READ: 'true',
    })

    expect(config.port).toBe(8080)
    expect(config.publicUrl).toBe('https://protoeln.org')
    expect(config.orcid).toEqual({
      baseUrl: 'https://orcid.org',
      clientId: 'APP-1',
      clientSecret: 'secret',
    })
    expect(config.sessionDays).toBe(7)
    expect(config.siteAdmins).toEqual(['0000-0002-1825-0097', '0000-0002-1694-233X'])
    expect(config.readOnly).toBe(true)
    expect(config.publicRead).toBe(true)
  })

  it('refuses an invalid site admin ORCID iD, session length, read-only or public-read setting', () => {
    expect(() => readConfig({ PROTOELN_SITE_ADMINS: '1234' })).toThrow(/1234/)
    expect(() => readConfig({ PROTOELN_SESSION_DAYS: '0' })).toThrow(/SESSION_DAYS/)
    expect(() => readConfig({ PROTOELN_READ_ONLY: 'yes' })).toThrow(/READ_ONLY/)
    expect(() => readConfig({ PROTOELN_PUBLIC_READ: 'yes' })).toThrow(/PUBLIC_READ/)
  })

  it('shortens the commit it was deployed from, and refuses anything else', () => {
    const commit = 'dc0da77e1b2c3d4e5f60718293a4b5c6d7e8f901'
    expect(readConfig({ PROTOELN_COMMIT: commit }).commit).toBe('dc0da77')
    for (const value of ['', 'main', 'dc0da7', 'DC0DA77']) {
      expect(() => readConfig({ PROTOELN_COMMIT: value })).toThrow(/PROTOELN_COMMIT/)
    }
  })

  it('reads how long the database connection may be idle, a whole number above 0', () => {
    expect(readConfig({ PROTOELN_DATABASE_IDLE_SECONDS: '60' }).databaseIdleSeconds).toBe(60)
    for (const value of ['0', '-1', '1.5', 'abc', '']) {
      expect(() => readConfig({ PROTOELN_DATABASE_IDLE_SECONDS: value })).toThrow(/IDLE_SECONDS/)
    }
  })

  it('reads the file store settings, all or none', () => {
    const settings = {
      PROTOELN_FILES_ENDPOINT: 'https://example.r2.cloudflarestorage.com/',
      PROTOELN_FILES_BUCKET: 'protoeln-files',
      PROTOELN_FILES_ACCESS_KEY_ID: 'key',
      PROTOELN_FILES_SECRET_ACCESS_KEY: 'secret',
    }

    expect(readConfig(settings).files).toEqual({
      endpoint: 'https://example.r2.cloudflarestorage.com/',
      bucket: 'protoeln-files',
      region: 'auto',
      accessKeyId: 'key',
      secretAccessKey: 'secret',
    })
    expect(() => readConfig({ ...settings, PROTOELN_FILES_BUCKET: '' })).toThrow(/or none/)
    expect(() =>
      readConfig({ ...settings, PROTOELN_FILES_ENDPOINT: 'http://example.org' }),
    ).toThrow(/https/)
  })
})

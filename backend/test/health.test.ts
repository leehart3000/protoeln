import { describe, it, expect } from 'vitest'
import request from 'supertest'

import { createApp } from '../src/app.ts'
import { readConfig } from '../src/config.ts'

describe('GET /api/v1/health', () => {
  it('reports that the API is up', async () => {
    const response = await request(createApp()).get('/api/v1/health')

    expect(response.status).toBe(200)
    expect(response.body).toEqual({ status: 'ok', commit: null })
  })

  it('says which commit it was deployed from', async () => {
    const config = readConfig({ PROTOELN_COMMIT: 'dc0da77e1b2c3d4e5f60718293a4b5c6d7e8f901' })
    const response = await request(createApp({ config })).get('/api/v1/health')

    expect(response.body).toEqual({ status: 'ok', commit: 'dc0da77' })
  })
})

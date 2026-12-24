import type { Page } from '@playwright/test'

import { expect, test } from './fixtures.ts'

// ProtoELN as a visitor reads it, with the example data (see backend/src/data/demo.ts)

const TITLE = 'Protein in lysates A to C'
const CONCLUSION = 'All three lysates are between 1 and 1.4 mg/mL. Load 20 µg of each on the gel.'

async function openFromTheList(page: Page) {
  await page.goto('/')
  await page
    .getByRole('navigation', { name: 'Main' })
    .getByRole('link', { name: 'Entries' })
    .click()
  await page.getByRole('link', { name: TITLE }).click()
}

async function expectTheEntry(page: Page) {
  await expect(page.getByRole('heading', { level: 1, name: TITLE })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Conclusion' })).toBeVisible()
  await expect(page.getByText(CONCLUSION)).toBeVisible()
  await expect(page.getByRole('cell', { name: '1.18' })).toBeVisible()
  await expect(page.getByText('The history check found no problems.')).toBeVisible()
  const versions = page.getByRole('region', { name: 'Versions' })
  // Newest first
  await expect(versions.getByRole('link', { name: /^Version \d+$/ })).toHaveText(['2', '1'])
}

test('the home page counts what a visitor can read', async ({ page }) => {
  await page.goto('/')

  const cards = page.getByRole('list', { name: "What's here" })
  await expect(cards.getByRole('link', { name: '1 Project', exact: true })).toBeVisible()
  await expect(cards.getByRole('link', { name: '1 Notebook', exact: true })).toBeVisible()
  await expect(cards.getByRole('link', { name: '3 Entries', exact: true })).toBeVisible()
})

test('a visitor can go from the home page to the list of entries, and to an entry', async ({
  page,
}) => {
  await page.goto('/')
  await page
    .getByRole('navigation', { name: 'Main' })
    .getByRole('link', { name: 'Entries' })
    .click()

  // One link for each entry, in the table's rows
  await expect(page.getByRole('table').getByRole('link')).toHaveCount(3)
  await page.getByRole('link', { name: TITLE }).click()

  await expectTheEntry(page)
})

test('an entry opens at its own address', async ({ page, request }) => {
  // Its code has the year in it, so it's asked for rather than written here
  const response = await request.get('/api/v1/entries')
  const entries = (await response.json()) as { code: string; title: string }[]
  const code = entries.find((entry) => entry.title === TITLE)?.code
  expect(code).toBeDefined()

  await page.goto(`/entries/${code}`)

  await expectTheEntry(page)
})

test('an earlier version shows the entry as it was then', async ({ page }) => {
  await openFromTheList(page)
  await page.getByRole('link', { name: 'Version 1' }).click()

  await expect(page.getByText('Version 1 of the entry')).toBeVisible()
  await expect(page.getByRole('cell', { name: '1.18' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Conclusion' })).toHaveCount(0)
  await expect(page.getByText(CONCLUSION)).toHaveCount(0)
})

test('a visitor is offered sign-in, and no way to edit', async ({ page }) => {
  await openFromTheList(page)

  await expect(page.getByRole('banner').getByRole('link', { name: 'Sign in' })).toBeVisible()
  // Once the entry and the header have loaded, so an Edit button would be there by now
  await expectTheEntry(page)
  await expect(page.getByRole('button', { name: 'Edit' })).toHaveCount(0)
})

test("an address that doesn't exist says so", async ({ page }) => {
  await page.goto('/no-such-page')

  await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible()
})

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

  const opened = await page.goto(`/entries/${code}`)

  expect(opened?.status()).toBe(200)
  await expectTheEntry(page)
})

// Asked for without a browser, as opening it would ask the API for a record that isn't there
test("an entry's address is a page, whether or not the entry is there", async ({ request }) => {
  const response = await request.get('/entries/ELN-2099-9999')

  expect(response.status()).toBe(200)
})

test('a missing script is not found, rather than answered with the page', async ({ request }) => {
  const response = await request.get('/assets/no-such-script.js')

  expect(response.status()).toBe(404)
  expect(await response.text()).not.toContain('id="app"')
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

test("an entry's page has its own title, and so does the list after it", async ({ page }) => {
  await openFromTheList(page)
  await expect(page).toHaveTitle(new RegExp(`^${TITLE} \\(ELN-\\d{4}-\\d{4}\\) \\| ProtoELN$`))

  await page
    .getByRole('navigation', { name: 'Main' })
    .getByRole('link', { name: 'Entries' })
    .click()

  await expect(page).toHaveTitle('Entries | ProtoELN')
})

// As the services that make link previews read it
test("the page as served has the link preview's tags", async ({ request }) => {
  const html = await (await request.get('/entries')).text()

  const content = (name: string) =>
    html.match(new RegExp(`<meta (?:name|property)="${name}" content="([^"]*)"`))?.[1]
  expect(content('description')).toContain('A prototype electronic lab notebook.')
  expect(content('og:type')).toBe('website')
  expect(content('og:site_name')).toBe('ProtoELN')
  expect(content('og:title')).toBe('ProtoELN | Electronic lab notebook')
  expect(content('og:description')).toBe(content('description'))
  expect(content('og:image')).toBe('https://protoeln.org/brand/link-preview.png')
  expect(content('og:image:width')).toBe('1200')
  expect(content('og:image:height')).toBe('630')
  expect(content('og:image:alt')).toContain('The ProtoELN logo')
  expect(content('twitter:card')).toBe('summary_large_image')
  expect(html).not.toContain('og:url')
  expect(html).not.toContain('rel="canonical"')
})

test("the preview's picture and robots.txt are files of their own", async ({ request }) => {
  const picture = await request.get('/brand/link-preview.png')
  expect(picture.headers()['content-type']).toBe('image/png')

  const robots = await request.get('/robots.txt')
  expect(robots.headers()['content-type']).toContain('text/plain')
  expect(await robots.text()).toBe(
    [
      "# Everything here may be read. The API isn't blocked, because pages get what they",
      '# show from it, but signing in is no use to a search engine and stores a record.',
      'User-agent: *',
      'Disallow: /api/v1/auth/',
      '',
    ].join('\n'),
  )
})

test.describe("an address that doesn't exist", () => {
  test.use({ missingAddress: '/no-such-page' })

  test('answers "not found", and says so', async ({ page }) => {
    const opened = await page.goto('/no-such-page')

    expect(opened?.status()).toBe(404)
    await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible()
  })
})

import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { screen } from '@testing-library/vue'
import userEvent from '@testing-library/user-event'

import { routes } from '../router'
import { SITE } from '../site'
import { notebook, project, protocol, versions } from './fixtures'
import { fakeApi, renderAt } from './helpers'

// The browser's title for each page

const HOME = 'ProtoELN | Electronic lab notebook'
const id = notebook.id
const canChange = { canContribute: true, canManageMembers: true }
const answers = {
  '/api/v1/projects/DEMO': { project: { ...project, ...canChange }, notebooks: [] },
  [`/api/v1/notebooks/${id}`]: {
    notebook: { ...notebook, canEdit: true },
    project: { code: 'DEMO', title: 'Example project', canContribute: true },
    entries: [],
  },
  '/api/v1/entries/ELN-2026-0001': {
    entry: protocol,
    notebook: { id, title: notebook.title },
    project: { code: 'DEMO', title: 'Example project' },
  },
  // The version has a title of its own, which the entry's has since moved on from
  '/api/v1/entries/ELN-2026-0001/versions/1': {
    ...versions[0],
    title: 'Bradford assay, first go',
    contentFormat: 'protoeln-doc/1',
    content: protocol.content,
    contentPeople: {},
    contentFiles: {},
    text: '',
    markdown: '',
  },
}

// The pages about a record: where each is, what it asks the API for, its title, and what its
// heading says when the record isn't there
const RECORD_PAGES = [
  {
    path: '/projects/DEMO',
    request: '/api/v1/projects/DEMO',
    title: 'Example project (DEMO)',
    missing: 'Project not found',
  },
  {
    path: `/notebooks/${id}`,
    request: `/api/v1/notebooks/${id}`,
    title: 'Protein assays',
    missing: 'Notebook not found',
  },
  {
    path: '/entries/ELN-2026-0001',
    request: '/api/v1/entries/ELN-2026-0001',
    title: 'Bradford assay for total protein (ELN-2026-0001)',
    missing: 'Entry not found',
  },
  {
    path: '/entries/ELN-2026-0001/versions/1',
    request: '/api/v1/entries/ELN-2026-0001/versions/1',
    title: 'Bradford assay, first go, version 1 (ELN-2026-0001)',
    missing: 'Version not found',
  },
  {
    path: '/projects/DEMO/edit',
    request: '/api/v1/projects/DEMO',
    title: 'Edit project: Example project',
    missing: 'Project not found',
  },
  {
    path: `/notebooks/${id}/edit`,
    request: `/api/v1/notebooks/${id}`,
    title: 'Edit notebook: Protein assays',
    missing: 'Notebook not found',
  },
  {
    path: '/projects/DEMO/notebooks/new',
    request: '/api/v1/projects/DEMO',
    title: 'New notebook',
    missing: 'Project not found',
  },
  {
    path: `/notebooks/${id}/entries/new`,
    request: `/api/v1/notebooks/${id}`,
    title: 'New entry',
    missing: 'Notebook not found',
  },
]

const OTHER = 'Another page | ProtoELN'

const currentTitle = () => document.title

// What the page asks of search engines: the contents of its robots tags
const robots = () =>
  [...document.head.querySelectorAll('meta[name="robots"]')].map((tag) =>
    tag.getAttribute('content'),
  )

// As a "not found" page before this one would have left it
function leaveNoindex() {
  document.head.insertAdjacentHTML('beforeend', '<meta name="robots" content="noindex">')
}

afterEach(() => {
  vi.unstubAllGlobals()
  document.head.querySelectorAll('meta[name="robots"]').forEach((tag) => tag.remove())
})

describe('page titles', () => {
  it.each([
    ['/projects', 'Projects'],
    ['/notebooks', 'Notebooks'],
    ['/entries', 'Entries'],
    ['/projects/new', 'New project'],
    ['/profile', 'Your profile'],
    ['/about', 'About'],
    ['/privacy', 'Privacy notice'],
    ['/no-such-page', 'Page not found'],
  ])('names %s', async (path, title) => {
    fakeApi({})
    await renderAt(path)
    expect(document.title).toBe(`${title} | ProtoELN`)
  })

  it("gives the home page the whole site's title, as index.html does", async () => {
    fakeApi({})
    await renderAt('/')
    expect(document.title).toBe(HOME)
    expect(SITE.preview.title).toBe(HOME)
    expect(readFileSync('index.html', 'utf8')).toContain(`<title>${HOME}</title>`)
  })

  it.each(RECORD_PAGES)('names the record at $path', async ({ path, title }) => {
    fakeApi(answers)
    await renderAt(path)
    await expect.poll(currentTitle).toBe(`${title} | ProtoELN`)
  })

  it.each(RECORD_PAGES)('is just "ProtoELN" while $path loads', async ({ path }) => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => new Promise<Response>(() => {})),
    )
    document.title = OTHER
    await renderAt(path)
    expect(document.title).toBe('ProtoELN')
  })

  it.each(RECORD_PAGES)('is just "ProtoELN" if $path can\'t load', async ({ path, request }) => {
    fakeApi({ ...answers, [request]: Response.json({ error: 'Broken' }, { status: 500 }) })
    document.title = OTHER
    await renderAt(path)
    expect(await screen.findByText(/Couldn't load the/)).toBeInTheDocument()
    expect(document.title).toBe('ProtoELN')
  })

  // A private record is answered in the same way as one that doesn't exist
  it.each(RECORD_PAGES)("says the record at $path isn't there", async ({ path, missing }) => {
    fakeApi({})
    await renderAt(path)
    expect(await screen.findByRole('heading', { name: missing })).toBeInTheDocument()
    expect(document.title).toBe(`${missing} | ProtoELN`)
  })

  it('changes on going from an entry to the entries list', async () => {
    fakeApi(answers)
    await renderAt('/entries/ELN-2026-0001')
    await expect
      .poll(currentTitle)
      .toBe('Bradford assay for total protein (ELN-2026-0001) | ProtoELN')

    await userEvent.click(screen.getByRole('link', { name: 'Entries' }))

    await expect.poll(currentTitle).toBe('Entries | ProtoELN')
  })

  it('follows a title once it is saved, not while it is typed', async () => {
    const renamed = { ...project, ...canChange, title: 'Renamed' }
    const changing: Record<string, unknown> = {
      ...answers,
      'PATCH /api/v1/projects/DEMO': { project: renamed, changed: true },
    }
    fakeApi(changing)
    await renderAt('/projects/DEMO/edit')

    const title = await screen.findByLabelText('Title')
    await userEvent.clear(title)
    await userEvent.type(title, 'Renamed')
    expect(document.title).toBe('Edit project: Example project | ProtoELN')

    changing['/api/v1/projects/DEMO'] = { project: renamed, notebooks: [] }
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }))

    await expect.poll(currentTitle).toBe('Renamed (DEMO) | ProtoELN')
  })

  // So that a page added later can't be forgotten
  it("leaves no route with another page's title", async () => {
    const kept: string[] = []
    for (const route of routes) {
      const path = route.path
        .replace(':pathMatch(.*)*', 'no-such-page')
        .replace(/:\w+/g, (param) => (param === ':code' ? 'DEMO' : '1'))
      fakeApi({})
      document.title = OTHER
      const { unmount } = await renderAt(path)
      if (currentTitle() === OTHER) kept.push(route.path)
      unmount()
    }
    expect(kept).toEqual([])
  })
})

describe('asking search engines not to list a page', () => {
  it.each(RECORD_PAGES)("asks when the record at $path isn't there", async ({ path, missing }) => {
    fakeApi({})
    await renderAt(path)
    await screen.findByRole('heading', { name: missing })
    expect(robots()).toEqual(['noindex'])
  })

  it.each(RECORD_PAGES)("doesn't ask while $path loads", async ({ path }) => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => new Promise<Response>(() => {})),
    )
    leaveNoindex()
    await renderAt(path)
    expect(robots()).toEqual([])
  })

  // A passing fault mustn't take a real record out of search results
  it.each(RECORD_PAGES)("doesn't ask if $path can't load", async ({ path, request }) => {
    fakeApi({ ...answers, [request]: Response.json({ error: 'Broken' }, { status: 500 }) })
    await renderAt(path)
    await screen.findByText(/Couldn't load the/)
    expect(robots()).toEqual([])
  })

  it.each(RECORD_PAGES)("doesn't ask when $path shows its record", async ({ path, title }) => {
    fakeApi(answers)
    leaveNoindex()
    await renderAt(path)
    await expect.poll(currentTitle).toBe(`${title} | ProtoELN`)
    expect(robots()).toEqual([])
  })

  it.each(['/', '/entries', '/about', '/privacy', '/profile', '/projects/new'])(
    "doesn't ask on %s",
    async (path) => {
      fakeApi({})
      leaveNoindex()
      await renderAt(path)
      expect(robots()).toEqual([])
    },
  )

  it('asks on "Page not found", with one tag', async () => {
    fakeApi({})
    leaveNoindex()
    await renderAt('/no-such-page')
    expect(robots()).toEqual(['noindex'])
  })

  it.each([
    ['/no-such-page', 'Page not found'],
    ['/entries/ELN-2099-9999', 'Entry not found'],
  ])('stops asking on going from %s to another page', async (path, heading) => {
    fakeApi({})
    await renderAt(path)
    await screen.findByRole('heading', { name: heading })

    await userEvent.click(screen.getByRole('link', { name: 'Entries' }))

    await expect.poll(currentTitle).toBe('Entries | ProtoELN')
    expect(robots()).toEqual([])
  })

  it('stops asking on going from "Page not found" to the home page', async () => {
    fakeApi({})
    await renderAt('/no-such-page')

    await userEvent.click(screen.getByRole('link', { name: 'Go to the home page' }))

    await expect.poll(currentTitle).toBe(HOME)
    expect(robots()).toEqual([])
  })

  it.each([
    ['/no-such-page', '/nor-this-one', 'Page not found'],
    ['/no-such-page', '/entries/ELN-2099-9999', 'Entry not found'],
    ['/entries/ELN-2099-9999', '/entries/ELN-2099-9998', 'Entry not found'],
    ['/entries/ELN-2099-9999', '/projects/NONE', 'Project not found'],
    ['/projects/NONE', '/no-such-page', 'Page not found'],
  ])('keeps asking on going from %s to %s, with one tag', async (from, to, heading) => {
    fakeApi({})
    const { router } = await renderAt(from)
    await expect.poll(robots).toEqual(['noindex'])

    await router.push(to)

    await screen.findByRole('heading', { name: heading })
    await expect.poll(robots).toEqual(['noindex'])
  })
})

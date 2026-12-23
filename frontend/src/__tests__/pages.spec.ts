import { afterEach, describe, expect, it, vi } from 'vitest'
import { screen, within } from '@testing-library/vue'
import userEvent from '@testing-library/user-event'

import { notebook, project, protocol, protocolSummary, versions } from './fixtures'

const where = {
  project: { code: 'DEMO', title: 'Example project' },
  notebook: { id: notebook.id, title: notebook.title },
}
import { fakeApi, renderAt } from './helpers'

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('home page', () => {
  it('has a card for each kind of record, saying how many there are', async () => {
    fakeApi({
      '/api/v1/projects': [project],
      '/api/v1/notebooks': [{ ...notebook, project: where.project }],
      '/api/v1/entries': [],
    })
    await renderAt('/')

    expect(await screen.findByRole('link', { name: '1 Project' })).toHaveAttribute(
      'href',
      '/projects',
    )
    expect(await screen.findByRole('link', { name: '1 Notebook' })).toHaveAttribute(
      'href',
      '/notebooks',
    )
    expect(await screen.findByRole('link', { name: '0 Entries' })).toHaveAttribute(
      'href',
      '/entries',
    )
  })

  // A card's grey bar is hidden from screen readers, so it can only be found by this
  const bar = (link: HTMLElement) => link.querySelector('[aria-hidden="true"].bg-line')

  it('shows a grey bar, not a dash, on each card while its count is loading', async () => {
    fakeApi({}).mockImplementation(() => new Promise<Response>(() => {}))
    await renderAt('/')

    const cards = within(screen.getByRole('list', { name: "What's here" }))
    for (const name of ['Projects', 'Notebooks', 'Entries']) {
      const link = cards.getByRole('link', { name })
      expect(bar(link)).toBeInTheDocument()
      expect(link).not.toHaveTextContent('–')
    }
  })

  it('shows only the label on a card whose list could not be loaded', async () => {
    fakeApi({
      '/api/v1/projects': new Response('', { status: 500 }),
      '/api/v1/notebooks': [{ ...notebook, project: where.project }],
      '/api/v1/entries': [],
    })
    await renderAt('/')

    expect(await screen.findByRole('link', { name: '1 Notebook' })).toBeInTheDocument()
    expect(await screen.findByRole('link', { name: '0 Entries' })).toBeInTheDocument()
    const cards = within(screen.getByRole('list', { name: "What's here" }))
    const link = cards.getByRole('link', { name: 'Projects' })
    await vi.waitFor(() => expect(bar(link)).not.toBeInTheDocument())
    expect(link.textContent.trim()).toBe('Projects')
    expect(link).toHaveAttribute('href', '/projects')
  })

  it('keeps a count that has loaded when a later refresh fails', async () => {
    const answers: Record<string, unknown> = { '/api/v1/projects': [project] }
    const fetchMock = fakeApi(answers)
    const projectRequests = () =>
      fetchMock.mock.calls.filter(([url]) => url === '/api/v1/projects').length
    await renderAt('/')
    await screen.findByRole('link', { name: '1 Project' })

    answers['/api/v1/projects'] = new Response('', { status: 500 })
    await userEvent.click(screen.getByRole('link', { name: 'About' }))
    await screen.findByRole('heading', { level: 1, name: /About/ })
    await userEvent.click(screen.getByRole('link', { name: 'ProtoELN' }))

    await vi.waitFor(() => expect(projectRequests()).toBe(2))
    // Time for the failure to reach the page
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(screen.getByRole('link', { name: '1 Project' })).toBeInTheDocument()
  })
})

describe('projects page', () => {
  it('shows a loading message, then the projects, each linking to its page', async () => {
    fakeApi({ '/api/v1/projects': [project] })
    await renderAt('/projects')

    expect(screen.getByText('Loading projects…')).toBeInTheDocument()
    expect(await screen.findByRole('link', { name: 'Example project' })).toHaveAttribute(
      'href',
      '/projects/DEMO',
    )
    expect(await screen.findByText('Public')).toBeInTheDocument()
  })

  it('shows the visitor’s role in a project as well as whether it is public', async () => {
    fakeApi({ '/api/v1/projects': [{ ...project, yourRole: 'admin' }] })
    await renderAt('/projects')

    expect(await screen.findByText('Admin')).toBeInTheDocument()
    expect(await screen.findByText('Public')).toBeInTheDocument()
  })

  it("doesn't call a project public if the site doesn't show public projects to everyone", async () => {
    fakeApi({
      '/api/v1/me': { user: null, readOnly: false, publicRead: false },
      '/api/v1/projects': [project],
    })
    await renderAt('/projects')

    await screen.findByRole('link', { name: 'Example project' })
    expect(screen.queryByText('Public')).not.toBeInTheDocument()
  })

  it('says when there are no projects to see', async () => {
    fakeApi({ '/api/v1/projects': [] })
    await renderAt('/projects')

    expect(await screen.findByText(/There are no projects you can see yet/)).toBeInTheDocument()
  })

  it('says when the projects could not be loaded', async () => {
    fakeApi({ '/api/v1/projects': new Response('', { status: 500 }) })
    await renderAt('/projects')

    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't load the projects")
  })
})

describe('project page', () => {
  it('shows the project and its notebooks', async () => {
    fakeApi({ '/api/v1/projects/DEMO': { project, notebooks: [notebook] } })
    await renderAt('/projects/DEMO')

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Example project' }),
    ).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Protein assays' })).toHaveAttribute(
      'href',
      `/notebooks/${notebook.id}`,
    )
    expect(screen.getByText('Josiah Carberry')).toBeInTheDocument()
    expect(screen.getByText('Invented example data, for trying out ProtoELN.')).toBeInTheDocument()
  })

  it('gives credit for its data, with web addresses as links', async () => {
    fakeApi({
      '/api/v1/projects/DEMO': {
        project: {
          ...project,
          sourceRepository: 'https://zenodo.org/records/1',
          licence: 'CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/).',
          citation: '',
        },
        notebooks: [],
      },
    })
    await renderAt('/projects/DEMO')

    expect(await screen.findByText('Source repository:')).toBeInTheDocument()
    expect(
      screen.getByRole('link', { name: 'https://zenodo.org/records/1 (opens in a new tab)' }),
    ).toHaveAttribute('href', 'https://zenodo.org/records/1')
    // The bracket and full stop after the address aren't part of it
    expect(
      screen.getByRole('link', {
        name: 'https://creativecommons.org/licenses/by/4.0/ (opens in a new tab)',
      }),
    ).toHaveAttribute('href', 'https://creativecommons.org/licenses/by/4.0/')
    expect(screen.queryByText('Citation:')).not.toBeInTheDocument()
  })

  it('says who can see the project, and the visitor’s role in it', async () => {
    fakeApi({
      '/api/v1/projects/DEMO': { project: { ...project, yourRole: 'admin' }, notebooks: [] },
    })
    await renderAt('/projects/DEMO')

    const details = await screen.findByRole('region', { name: 'Details' })
    expect(within(details).getByText('Public')).toBeInTheDocument()
    expect(within(details).getByText('Anyone can read it, without signing in.')).toBeInTheDocument()
    expect(within(details).getByText('Your role:').nextElementSibling).toHaveTextContent('Admin')
    expect(within(details).getByText('Code:').nextElementSibling).toHaveTextContent('DEMO')
  })

  it('calls a project private if the site doesn’t show public projects to everyone', async () => {
    fakeApi({
      '/api/v1/me': { user: null, readOnly: false, publicRead: false },
      '/api/v1/projects/DEMO': { project, notebooks: [] },
    })
    await renderAt('/projects/DEMO')

    expect(await screen.findByText('Private')).toBeInTheDocument()
    expect(screen.getByText(/It's marked public, but this site/)).toBeInTheDocument()
  })

  it('says a project is not found, which is also what private projects show', async () => {
    fakeApi({})
    await renderAt('/projects/SECRET')

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Project not found' }),
    ).toBeInTheDocument()
  })
})

describe('notebook page', () => {
  it('lists the entries, with a trail back to the project', async () => {
    fakeApi({
      [`/api/v1/notebooks/${notebook.id}`]: {
        notebook,
        project: where.project,
        entries: [protocolSummary],
      },
    })
    await renderAt(`/notebooks/${notebook.id}`)

    expect(
      await screen.findByRole('link', { name: 'Bradford assay for total protein' }),
    ).toHaveAttribute('href', '/entries/ELN-2026-0001')
    const details = screen.getByRole('region', { name: 'Details' })
    expect(within(details).getByText('Measuring protein in cell lysates.')).toBeInTheDocument()
    expect(within(details).getByText('Owner:').nextElementSibling).toHaveTextContent(
      'Josiah Carberry',
    )
    expect(within(details).queryByText('Original authors:')).not.toBeInTheDocument()
    const row = screen.getByRole('link', { name: 'Bradford assay for total protein' }).closest('tr')
    expect(within(row!).getByText('Protocol')).toBeInTheDocument()
    expect(within(row!).getByText('Draft')).toBeInTheDocument()
    expect(within(row!).queryByText('Imported')).not.toBeInTheDocument()
    const trail = screen.getByRole('navigation', { name: 'Breadcrumb' })
    expect(within(trail).getByRole('link', { name: 'DEMO' })).toHaveAttribute(
      'href',
      '/projects/DEMO',
    )
  })

  it('names its owner, and everyone who wrote its imported entries', async () => {
    fakeApi({
      [`/api/v1/notebooks/${notebook.id}`]: {
        notebook: { ...notebook, originalAuthors: ['Harding, Rachel', 'B', 'C', 'D'] },
        project: where.project,
        entries: [],
      },
    })
    await renderAt(`/notebooks/${notebook.id}`)

    const details = await screen.findByRole('region', { name: 'Details' })
    expect(within(details).getByText('Owner:').nextElementSibling).toHaveTextContent(
      'Josiah Carberry',
    )
    expect(within(details).getByText('Original authors:').nextElementSibling).toHaveTextContent(
      'Harding, Rachel; B; C; D',
    )
  })
})

describe('lists of every notebook and entry', () => {
  it('lists every notebook, saying which project each is in', async () => {
    fakeApi({ '/api/v1/notebooks': [{ ...notebook, project: where.project }] })
    await renderAt('/notebooks')

    const link = await screen.findByRole('link', { name: 'Protein assays' })
    expect(link).toHaveAttribute('href', `/notebooks/${notebook.id}`)
    expect(link.closest('tr')).toHaveTextContent('DEMO')
    expect(screen.queryByText(/Original authors/)).not.toBeInTheDocument()
  })

  it('credits whoever wrote a notebook’s imported entries, beside its owner', async () => {
    fakeApi({
      '/api/v1/notebooks': [
        { ...notebook, project: where.project, originalAuthors: ['Klug, Dana'] },
      ],
    })
    await renderAt('/notebooks')

    const link = await screen.findByRole('link', { name: 'Protein assays' })
    const row = within(link.closest('tr')!)
    expect(row.getByText('Original authors: Klug, Dana')).toBeInTheDocument()
    expect(row.getByText('Josiah Carberry')).toBeInTheDocument()
  })

  it('lists every entry, saying where each is', async () => {
    fakeApi({ '/api/v1/entries': [{ ...protocolSummary, ...where }] })
    await renderAt('/entries')

    const link = await screen.findByRole('link', { name: 'Bradford assay for total protein' })
    expect(link).toHaveAttribute('href', '/entries/ELN-2026-0001')
    expect(link.closest('tr')).toHaveTextContent('Protein assays · DEMO')
    expect(within(link.closest('tr')!).getByText('Josiah Carberry')).toBeInTheDocument()
  })

  it.each([
    [['Klug, Dana'], 'Klug, Dana', 'Imported, original authors: Klug, Dana'],
    [
      ['Harding, Rachel', 'Duan, Shili'],
      'Harding, Rachel; Duan, Shili',
      'Imported, original authors: Harding, Rachel; Duan, Shili',
    ],
    [
      ['Harding, Rachel', 'B', 'C', 'D'],
      'Harding, Rachel and 3 others',
      'Imported, original authors: Harding, Rachel and 3 others',
    ],
    [[], 'Not recorded', 'Imported'],
  ])('credits an imported entry to %j, not to its importer', async (authors, shown, line) => {
    fakeApi({ '/api/v1/entries': [{ ...protocolSummary, ...where, originalAuthors: authors }] })
    await renderAt('/entries')

    const link = await screen.findByRole('link', { name: 'Bradford assay for total protein' })
    const row = within(link.closest('tr')!)
    expect(row.getByText(shown)).toBeInTheDocument()
    expect(row.queryByText('Josiah Carberry')).not.toBeInTheDocument()
    // Where it came from, and where it is in the workflow, are separate facts
    const headers = screen.getAllByRole('columnheader').map((header) => header.textContent)
    const status = row.getAllByRole('cell')[headers.indexOf('Status')]
    expect(status).toHaveTextContent(/^Draft$/)
    expect(link.nextElementSibling?.textContent?.trim()).toBe(line)
  })

  it('says nothing about importing for an entry written here', async () => {
    fakeApi({ '/api/v1/entries': [{ ...protocolSummary, ...where, originalAuthors: null }] })
    await renderAt('/entries')

    const link = await screen.findByRole('link', { name: 'Bradford assay for total protein' })
    expect(link.closest('tr')).not.toHaveTextContent('Imported')
  })
})

describe('entry page', () => {
  function answers(check: unknown) {
    return {
      '/api/v1/entries/ELN-2026-0001': {
        entry: protocol,
        notebook: { id: notebook.id, title: notebook.title },
        project: { code: 'DEMO', title: 'Example project' },
      },
      '/api/v1/entries/ELN-2026-0001/versions': versions,
      '/api/v1/entries/ELN-2026-0001/history-check': check,
    }
  }

  it('credits an imported entry’s source and original authors', async () => {
    const imported = {
      ...protocol,
      originalAuthors: ['Harding, Rachel', 'Duan, Shili'],
      tags: ['huntingtin'],
      source: {
        url: 'https://zenodo.org/records/841818',
        doi: '10.5281/zenodo.841818',
        authors: ['Harding, Rachel', 'Duan, Shili'],
        publishedOn: '2017-07-19',
        licence: 'CC BY 4.0',
        citation: 'Harding, R. & Duan, S. (2017). https://doi.org/10.5281/zenodo.841818',
        changes: 'Converted from Word',
      },
    }
    fakeApi({
      ...answers({ intact: true, problems: [] }),
      '/api/v1/entries/ELN-2026-0001': {
        ...answers(null)['/api/v1/entries/ELN-2026-0001'],
        entry: imported,
      },
    })
    await renderAt('/entries/ELN-2026-0001')

    const details = await screen.findByRole('region', { name: 'Details' })
    expect(within(details).getByText('Imported by:').nextElementSibling).toHaveTextContent(
      'Josiah Carberry',
    )
    expect(within(details).getByText('Status:').nextElementSibling).toHaveTextContent(/^Draft$/)
    expect(screen.getByRole('heading', { level: 2, name: 'Current draft' })).toBeInTheDocument()
    expect(within(details).getByText('Original authors:').nextElementSibling).toHaveTextContent(
      'Harding, Rachel; Duan, Shili',
    )
    expect(within(details).getByText('Published:').nextElementSibling).toHaveTextContent(
      '19 July 2017',
    )
    expect(
      within(details).getByRole('link', {
        name: 'https://zenodo.org/records/841818 (opens in a new tab)',
      }),
    ).toHaveAttribute('href', 'https://zenodo.org/records/841818')
    expect(within(details).getAllByRole('link', { name: /doi\.org/ })).toHaveLength(2)
    expect(within(details).getByText('huntingtin')).toBeInTheDocument()
    expect(within(details).getByText('Changes:').nextElementSibling).toHaveTextContent(
      'Converted from Word',
    )
  })

  it('names the author of an entry written here, with no source', async () => {
    fakeApi(answers({ intact: true, problems: [] }))
    await renderAt('/entries/ELN-2026-0001')

    const details = await screen.findByRole('region', { name: 'Details' })
    expect(within(details).getByText('Author:')).toBeInTheDocument()
    expect(within(details).getByText('Status:').nextElementSibling).toHaveTextContent(/^Draft$/)
    expect(screen.getByRole('heading', { level: 2, name: 'Current draft' })).toBeInTheDocument()
    expect(within(details).queryByText('Source')).not.toBeInTheDocument()
  })

  it('lists the entries that link to it, and links to entries in its content', async () => {
    const linking = {
      ...protocolSummary,
      ...where,
      code: 'ELN-2026-0002',
      title: 'Blot 1',
      linkedIn: { draft: false, versions: [1, 2] },
    }
    const linked = {
      ...protocol,
      content: {
        type: 'doc' as const,
        content: [
          {
            type: 'recordLink' as const,
            attrs: {
              system: 'protoeln',
              kind: 'entry',
              url: '/entries/ELN-2026-0003',
              label: 'Lysate prep',
              externalId: 'ELN-2026-0003',
            },
          },
        ],
      },
    }
    fakeApi({
      ...answers({ intact: true, problems: [] }),
      '/api/v1/entries/ELN-2026-0001': {
        entry: linked,
        notebook: { id: notebook.id, title: notebook.title },
        project: { code: 'DEMO', title: 'Example project' },
      },
      '/api/v1/entries/ELN-2026-0001/linked-from': [linking],
    })
    await renderAt('/entries/ELN-2026-0001')

    expect(await screen.findByRole('link', { name: 'Lysate prep' })).toHaveAttribute(
      'href',
      '/entries/ELN-2026-0003',
    )
    expect(screen.getByText('(entry ELN-2026-0003)')).toBeInTheDocument()
    const heading = await screen.findByRole('heading', { name: 'Linked from' })
    const section = within(heading.closest('section')!)
    expect(section.getByRole('link', { name: 'Blot 1' })).toHaveAttribute(
      'href',
      '/entries/ELN-2026-0002',
    )
    expect(section.getByText(/^In versions 1 and 2/)).toHaveTextContent(
      'In versions 1 and 2 · Protein assays · DEMO',
    )
  })

  it('shows a version, with its fingerprint and content', async () => {
    fakeApi({
      ...answers({ intact: true, problems: [] }),
      '/api/v1/entries/ELN-2026-0001/versions/1': {
        ...versions[0],
        contentFormat: 'protoeln-doc/1',
        content: protocol.content,
        contentPeople: {},
        contentFiles: {},
        text: '',
        markdown: '',
      },
    })
    await renderAt('/entries/ELN-2026-0001/versions/1')

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Bradford assay for total protein' }),
    ).toBeInTheDocument()
    expect(screen.getByText(versions[0]!.hash)).toBeInTheDocument()
    expect(
      screen.getByText(/Versions can't be edited or deleted in ProtoELN\./),
    ).toBeInTheDocument()
    expect(screen.getByText('None: this is the first version')).toBeInTheDocument()
    expect(screen.getByText('Read absorbance at 595 nm.')).toBeInTheDocument()
    // Back to the entry, in the breadcrumbs and in the sentence under the title
    const back = await screen.findAllByRole('link', { name: 'ELN-2026-0001' })
    expect(back.map((link) => link.getAttribute('href'))).toEqual([
      '/entries/ELN-2026-0001',
      '/entries/ELN-2026-0001',
    ])
  })

  it('credits the original authors on an imported entry’s version', async () => {
    const written = answers({ intact: true, problems: [] })
    fakeApi({
      ...written,
      '/api/v1/entries/ELN-2026-0001': {
        ...written['/api/v1/entries/ELN-2026-0001'],
        entry: {
          ...protocol,
          originalAuthors: ['Klug, Dana'],
          source: {
            url: 'https://zenodo.org/records/1',
            doi: '',
            authors: ['Klug, Dana'],
            publishedOn: '',
            licence: '',
            citation: '',
            changes: '',
          },
        },
      },
      '/api/v1/entries/ELN-2026-0001/versions/1': {
        ...versions[0],
        contentFormat: 'protoeln-doc/1',
        content: protocol.content,
        contentPeople: {},
        contentFiles: {},
        text: '',
        markdown: '',
      },
    })
    await renderAt('/entries/ELN-2026-0001/versions/1')

    const label = await screen.findByText('Original authors')
    expect(label.nextElementSibling).toHaveTextContent('Klug, Dana')
    expect(screen.getByText('Made by').nextElementSibling).toHaveTextContent('Josiah Carberry')
  })

  it('shows the entry’s content and versions, and that no problems were found', async () => {
    fakeApi(answers({ intact: true, problems: [] }))
    await renderAt('/entries/ELN-2026-0001')

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Bradford assay for total protein' }),
    ).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 4, name: 'Materials' })).toBeInTheDocument()
    expect(screen.getByRole('cell', { name: 'EX-0042' })).toBeInTheDocument()
    expect(screen.getByText('To do:')).toBeInTheDocument()
    expect(screen.getByText('Read absorbance at 595 nm.')).toBeInTheDocument()
    expect(await screen.findByText('First version')).toBeInTheDocument()
    expect(screen.getByTitle(versions[0]!.hash)).toHaveTextContent(/^a1b2c3d$/)
    expect(screen.getByRole('link', { name: 'Version 1' })).toHaveAttribute(
      'href',
      '/entries/ELN-2026-0001/versions/1',
    )
    expect(await screen.findByText('The history check found no problems.')).toBeInTheDocument()
    expect(
      screen.getByText(
        /It can't show every change by someone who can edit the database, as they could also change what it checks against\.$/,
      ),
    ).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.queryByText('Checking the history…')).not.toBeInTheDocument()
  })

  const CHECK = '/api/v1/entries/ELN-2026-0001/history-check'
  const VERSIONS = '/api/v1/entries/ELN-2026-0001/versions'
  const problem = "Version 1 doesn't match its fingerprint"
  const found = { intact: false, problems: [problem] }
  const failedMessage = "The history couldn't be checked. Please try again in a moment."

  it('lists the problems found, above the versions', async () => {
    fakeApi(answers(found))
    await renderAt('/entries/ELN-2026-0001')

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('The history check found problems:')
    expect(within(alert).getByRole('listitem')).toHaveTextContent(problem)
    const link = await screen.findByRole('link', { name: 'Version 1' })
    expect(alert.compareDocumentPosition(link)).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
    expect(screen.queryByText('The history check found no problems.')).not.toBeInTheDocument()
  })

  it('says there are no versions yet when there are none and no problems', async () => {
    fakeApi({ ...answers({ intact: true, problems: [] }), [VERSIONS]: [] })
    await renderAt('/entries/ELN-2026-0001')

    expect(await screen.findByText('No versions yet.')).toBeInTheDocument()
    expect(screen.queryByText('The history check found no problems.')).not.toBeInTheDocument()
  })

  it('lists the problems, instead of "No versions yet", when no versions are listed', async () => {
    fakeApi({
      ...answers({ intact: false, problems: ['Versions 1 and 2 are missing'] }),
      [VERSIONS]: [],
    })
    await renderAt('/entries/ELN-2026-0001')

    expect(await screen.findByRole('alert')).toHaveTextContent('Versions 1 and 2 are missing')
    expect(screen.queryByText('No versions yet.')).not.toBeInTheDocument()
  })

  it.each([
    ['fails', new Response(null, { status: 500 })],
    ['is not found', new Response(null, { status: 404 })],
  ])('says the history could not be checked when the check %s', async (_, response) => {
    fakeApi({ ...answers(response), [VERSIONS]: [] })
    await renderAt('/entries/ELN-2026-0001')

    expect(await screen.findByRole('alert')).toHaveTextContent(failedMessage)
    expect(screen.queryByText('No versions yet.')).not.toBeInTheDocument()
  })

  it('says it is checking the history until the answer comes', async () => {
    const fetchMock = fakeApi(answers(null))
    const answer = fetchMock.getMockImplementation()!
    fetchMock.mockImplementation((url, init) =>
      url === CHECK ? new Promise<Response>(() => {}) : answer(url, init),
    )
    await renderAt('/entries/ELN-2026-0001')

    expect(await screen.findByRole('link', { name: 'Version 1' })).toBeInTheDocument()
    expect(screen.getByText('Checking the history…')).toBeInTheDocument()
    expect(screen.queryByText('The history check found no problems.')).not.toBeInTheDocument()
  })

  it('shows the check’s result even if the versions can’t be listed', async () => {
    fakeApi({ ...answers(found), [VERSIONS]: new Response(null, { status: 500 }) })
    await renderAt('/entries/ELN-2026-0001')

    expect(await screen.findByText(/Couldn't load the versions/)).toBeInTheDocument()
    expect(await screen.findByText(problem)).toBeInTheDocument()
  })

  it('lists a damaged version that has no date or fingerprint', async () => {
    fakeApi({
      ...answers(found),
      [VERSIONS]: [{ ...versions[0], createdAt: undefined, hash: undefined }],
    })
    await renderAt('/entries/ELN-2026-0001')

    const link = await screen.findByRole('link', { name: 'Version 1' })
    expect(within(link.closest('tr')!).getAllByText('Not recorded')).toHaveLength(2)
  })

  it('says an entry is not found', async () => {
    fakeApi({})
    await renderAt('/entries/ELN-2026-9999')

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Entry not found' }),
    ).toBeInTheDocument()
  })
})

describe('other addresses', () => {
  it('says the page is not found', async () => {
    fakeApi({})
    await renderAt('/nowhere')

    expect(screen.getByRole('heading', { level: 1, name: 'Page not found' })).toBeInTheDocument()
  })
})

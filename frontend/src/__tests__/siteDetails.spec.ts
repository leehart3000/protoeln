import { afterEach, describe, expect, it, vi } from 'vitest'
import { screen, within } from '@testing-library/vue'

import { SITE } from '../site'
import { siteDetailsApply } from '../siteDetails'
import { fakeApi, renderAt } from './helpers'

// Whose details the About and Privacy pages show, and what a copy of the site shows instead

const GUIDE = 'https://gitlab.com/leehart3000/protoeln/-/blob/main/docs/deployment.md'

afterEach(() => {
  vi.unstubAllGlobals()
  SITE.importedEntries = true
})

describe("the rule for where site.ts's details apply", () => {
  it.each([
    'https://protoeln.org',
    'https://staging.protoeln.org',
    'http://localhost:5174',
    'http://127.0.0.1:4175',
  ])('applies them at %s', (address) => {
    expect(siteDetailsApply(new URL(address))).toBe(true)
  })

  it.each([
    'https://protoeln.org.example.com',
    'https://notprotoeln.org',
    'http://192.168.1.20:5174',
    'http://protoeln.org',
    'https://protoeln.org:8443',
    'https://www.protoeln.org',
    'http://localhost.example.com',
  ])("doesn't apply them at %s", (address) => {
    expect(siteDetailsApply(new URL(address))).toBe(false)
  })
})

describe('a copy of the site at another address', () => {
  async function renderCopy(path: string) {
    vi.stubGlobal('location', new URL(`https://eln.example.org${path}`))
    fakeApi({})
    const view = await renderAt(path)
    // Nothing of our operator's, in the text or in a link
    for (const detail of [SITE.operator, SITE.contactEmail, SITE.regulator.name, 'ico.org.uk']) {
      expect(view.container.innerHTML).not.toContain(detail)
    }
    const footer = screen.getByRole('contentinfo')
    expect(within(footer).getByRole('link', { name: /free software/ })).toHaveAttribute(
      'href',
      SITE.sourceUrl,
    )
    return view
  }

  it('shows none of the privacy notice, and says why', async () => {
    await renderCopy('/privacy')

    expect(screen.getByRole('heading', { level: 1, name: 'Privacy notice' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { level: 2 })).not.toBeInTheDocument()
    const main = screen.getByRole('main')
    expect(main.textContent.replace(/\s+/g, ' ')).toContain(
      "The people who run this copy of ProtoELN haven't added their privacy notice yet. " +
        'Please ask them how your personal data is used here.',
    )
    expect(main).toHaveTextContent(
      "The authors of ProtoELN don't run this site, and don't hold its data.",
    )
    expect(main).toHaveTextContent('If you run it, the deployment guide')
    expect(within(main).getByRole('link', { name: /the deployment guide/ })).toHaveAttribute(
      'href',
      GUIDE,
    )
  })

  it("doesn't say who runs it, but still links to the privacy notice", async () => {
    await renderCopy('/about')

    expect(
      screen.getByText(/The people who run this copy of ProtoELN haven't said who they are yet\./),
    ).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'privacy notice' })).toHaveAttribute('href', '/privacy')
  })
})

describe('a site with no imported entries', () => {
  it('leaves out what the privacy notice says about them', async () => {
    SITE.importedEntries = false
    fakeApi({})
    await renderAt('/privacy')

    expect(screen.getByRole('heading', { level: 2, name: 'Complaints' })).toBeInTheDocument()
    expect(
      screen.queryByRole('heading', { name: 'If your work was imported here' }),
    ).not.toBeInTheDocument()
    expect(screen.queryByText(/Imported entries, with/)).not.toBeInTheDocument()
    expect(screen.queryByText(/openly published science/)).not.toBeInTheDocument()
  })
})

import { describe, expect, it } from 'vitest'

import { toPlainText } from '../src/index.ts'
import { example } from './example.ts'

// Each version keeps the copy made from its content, and the history check makes it again to
// compare. So the same content must give the same copy for ever: changing an expected copy here
// would make versions already made fail the check.
describe('toPlainText', () => {
  it('pads a table row that is shorter than the others, so the columns line up', () => {
    const cell = (text: string) => ({
      type: 'tableCell' as const,
      content: [{ type: 'paragraph' as const, content: [{ type: 'text' as const, text }] }],
    })
    expect(
      toPlainText({
        type: 'doc',
        content: [
          {
            type: 'table',
            content: [
              { type: 'tableRow', content: [cell('a'), cell('b')] },
              { type: 'tableRow', content: [cell('c')] },
            ],
          },
        ],
      }),
    ).toBe('a\tb\nc\t')
  })

  it('keeps every word of text, without formatting, with blocks separated by blank lines', () => {
    expect(toPlainText(example)).toBe(
      [
        'Aim',
        'Measure p53 in H2O\nSee run_01.csv and the protocol (10-3 M, 2 * 3 #1), urgent',
        '- Control\n- Treated',
        '3. Lyse',
        'Keep on ice.',
        'x = 1\ny = 2',
        'Lane\tBand\n1\ta|b',
        '[Data: D1]',
        '[File: Gel photo]',
        '[x] Transfer to membrane',
        '[ ] Block',
        'Anti-p53, Acme, AB-1, L42, 1:1000\nMilk powder',
        'Sample S-1 (https://protolims.org/s/1)',
      ].join('\n\n'),
    )
  })

  it('names a file by its id when it has no caption', () => {
    expect(
      toPlainText({ type: 'doc', content: [{ type: 'fileBlock', attrs: { fileId: 'F2' } }] }),
    ).toBe('[File: F2]')
  })

  it('gives empty text for an empty document', () => {
    expect(toPlainText({ type: 'doc', content: [] })).toBe('')
  })
})

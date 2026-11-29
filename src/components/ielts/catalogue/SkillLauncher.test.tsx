import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { type TestLauncherSkill, TestLaunchers } from './SkillLauncher'

type Latest = { href: string; label: string } | null
type Part = { label: string; part: number; value: string | null }

/** The same value for practice and mock. */
const both = <T,>(value: T) => ({ practice: value, mock: value })

const EMPTY_PARTS: Part[] = [1, 2, 3].map(part => ({
  label: `Passage ${part}`,
  part,
  value: null,
}))

function launcher(
  skill: 'reading' | 'writing',
  mockBlockedReason: string | null = null,
  latest: Latest = null,
  parts: Part[] = EMPTY_PARTS
): TestLauncherSkill {
  return {
    // Results live in practice; the mock side stays empty unless a test
    // says otherwise.
    latest: { practice: latest, mock: null },
    meta: { mock: '60 min', practice: '3 passages' },
    mockBlockedReason,
    parts: { practice: parts, mock: EMPTY_PARTS },
    skill,
    slug: 't',
    title: skill === 'reading' ? 'Reading' : 'Writing',
  }
}

function renderLauncher(
  mockBlockedReason: string | null = null,
  latest: Latest = null
) {
  return render(
    <TestLaunchers skills={[launcher('reading', mockBlockedReason, latest)]} />
  )
}

const go = () => screen.queryByRole('link', { name: /^Go/ })
const goHref = () => go()?.getAttribute('href')
const ringed = () =>
  [...document.querySelectorAll('[data-next-skill]')].map(element =>
    element.getAttribute('aria-label')
  )

describe('SkillLauncher', () => {
  it('Go opens the whole skill: practice, or the mock after the switch', () => {
    renderLauncher()

    expect(goHref()).toBe('/ielts/t/reading')

    fireEvent.click(screen.getByRole('button', { name: 'Mock' }))

    expect(goHref()).toBe('/ielts/t/reading/mock')
  })

  it('nothing to choose: only the latest result and Go', () => {
    renderLauncher(null, { href: '/ielts/attempts/r1', label: 'Band 7.5' })

    expect(screen.queryByRole('radio')).toBeNull()
    expect(screen.queryByText('Full test')).toBeNull()
    expect(screen.getByRole('link', { name: /Latest result/ })).toHaveAttribute(
      'href',
      '/ielts/attempts/r1'
    )
    // The band shows once, on the latest result row.
    expect(screen.getAllByText('Band 7.5')).toHaveLength(1)
  })

  it('every part is a pill: its score when done, empty and dashed when not', () => {
    render(
      <TestLaunchers
        skills={[
          launcher(
            'reading',
            null,
            { href: '/ielts/attempts/r1', label: '23/27' },
            [
              { label: 'Passage 1', part: 1, value: '12/13' },
              { label: 'Passage 2', part: 2, value: '11/14' },
              { label: 'Passage 3', part: 3, value: null },
            ]
          ),
        ]}
      />
    )

    const pills = document.querySelector('[data-parts]')!

    expect(pills.children).toHaveLength(3)
    expect(pills.querySelectorAll('[data-part-done]')).toHaveLength(2)
    expect(pills.children[0].className).toContain('rounded-full')
    expect(pills.children[0].textContent).toContain('12/13')
    // The pill names its part in full.
    expect(pills.children[1].textContent).toBe('Passage 211/14')
    expect(screen.getByText('Passage 2')).toBeVisible()
    expect(pills.children[2].className).toContain('border-dashed')
    expect(pills.children[2].textContent).toContain('Passage 3')
    expect(screen.getByText('Passage 3: no score yet')).toBeInTheDocument()
    // The pills are part of the link to the skill's review.
    expect(pills.closest('a')).toHaveAttribute('href', '/ielts/attempts/r1')
  })

  it('a skill never taken still shows its parts, all empty, and no link', () => {
    renderLauncher()

    const pills = document.querySelector('[data-parts]')!

    expect(pills.children).toHaveLength(3)
    expect(pills.querySelector('[data-part-done]')).toBeNull()
    expect(pills.closest('a')).toBeNull()
  })

  it('a mock that cannot start shows only why: no disabled Go', () => {
    renderLauncher('Needs audio.')

    fireEvent.click(screen.getByRole('button', { name: 'Mock' }))

    expect(screen.queryByRole('button', { name: /^Go/ })).toBeNull()
    expect(go()).toBeNull()
    expect(screen.getByText('Needs audio.')).toBeTruthy()
  })

  it('one Go for the whole test: it opens the next skill, whose card is ringed', () => {
    render(
      <TestLaunchers
        nextSkill={both('writing' as const)}
        skills={[launcher('reading'), launcher('writing')]}
      />
    )

    expect(screen.getAllByRole('link', { name: /^Go/ })).toHaveLength(1)
    expect(goHref()).toBe('/ielts/t/writing')
    expect(go()).toHaveTextContent('Writing')
    expect(go()?.className).toMatch(/(^|\s)bg-cta(\s|$)/)
    expect(ringed()).toEqual(['Writing'])
  })

  it('with every skill banded, Go starts again from the first skill', () => {
    render(
      <TestLaunchers
        nextSkill={both(null)}
        skills={[launcher('reading'), launcher('writing')]}
      />
    )

    expect(goHref()).toBe('/ielts/t/reading')
    expect(ringed()).toEqual(['Reading'])
  })

  it('a mock that cannot start is skipped: Go opens the next one that can', () => {
    render(
      <TestLaunchers
        nextSkill={both('reading' as const)}
        skills={[launcher('reading', 'Needs audio.'), launcher('writing')]}
      />
    )

    expect(goHref()).toBe('/ielts/t/reading')

    fireEvent.click(screen.getByRole('button', { name: 'Mock' }))

    expect(goHref()).toBe('/ielts/t/writing/mock')
    expect(ringed()).toEqual(['Writing'])
    expect(screen.getByText('Needs audio.')).toBeInTheDocument()
  })

  it('the Overall link opens the result board, once there is a result', () => {
    const { rerender } = render(
      <TestLaunchers skills={[launcher('reading')]} />
    )

    expect(document.querySelector('[data-overall-link]')).toBeNull()

    rerender(
      <TestLaunchers
        overall={{
          practice: { href: '/ielts/t/result', value: '8.0' },
          mock: null,
        }}
        skills={[launcher('reading')]}
      />
    )

    const link = screen.getByRole('link', { name: /Overall/ })

    expect(link).toHaveAttribute('href', '/ielts/t/result')
    expect(link).toHaveTextContent('8.0')

    // Never sat as a mock: no overall to open there.
    fireEvent.click(screen.getByRole('button', { name: 'Mock' }))
    expect(document.querySelector('[data-overall-link]')).toBeNull()
  })

  it('mock shows its own results: empty when only practice was done', () => {
    render(
      <TestLaunchers
        skills={[
          launcher(
            'reading',
            null,
            { href: '/ielts/attempts/r1', label: 'Band 7.5' },
            [{ label: 'Passage 1', part: 1, value: '12/13' }]
          ),
        ]}
      />
    )

    expect(screen.getByRole('link', { name: /Latest result/ })).toBeVisible()
    expect(document.querySelectorAll('[data-part-done]')).toHaveLength(1)

    fireEvent.click(screen.getByRole('button', { name: 'Mock' }))

    expect(screen.queryByRole('link', { name: /Latest result/ })).toBeNull()
    expect(screen.queryByText('Band 7.5')).toBeNull()
    expect(document.querySelector('[data-part-done]')).toBeNull()
    expect(document.querySelector('[data-parts]')!.children).toHaveLength(3)
  })

  it('two zones: the top of a card opens its skill, the bottom its result', () => {
    render(
      <TestLaunchers
        nextSkill={both('reading' as const)}
        skills={[
          launcher('reading', null, {
            href: '/ielts/attempts/r1',
            label: 'Band 7.5',
          }),
          launcher('writing'),
        ]}
      />
    )

    const top = (name: RegExp) => screen.getByRole('link', { name })
    const reading = top(/^Reading/)
    const result = screen.getByRole('link', { name: /Latest result/ })

    expect(top(/^Writing/)).toHaveAttribute('href', '/ielts/t/writing')
    expect(reading).toHaveAttribute('href', '/ielts/t/reading')
    expect(result).toHaveAttribute('href', '/ielts/attempts/r1')
    // Separate zones: neither link holds or covers the other.
    expect(reading.contains(result)).toBe(false)
    expect(result.contains(reading)).toBe(false)
    expect(reading.className).not.toContain('inset-0')
    // The pills belong to the result zone, not to the skill link.
    expect(document.querySelector('[data-parts]')!.closest('a')).toBe(result)

    fireEvent.click(screen.getByRole('button', { name: 'Mock' }))

    expect(top(/^Writing/)).toHaveAttribute('href', '/ielts/t/writing/mock')
  })

  it('the card of a mock that cannot start is not a link', () => {
    renderLauncher('Needs audio.')

    fireEvent.click(screen.getByRole('button', { name: 'Mock' }))

    expect(document.querySelector('[data-skill-link]')).toBeNull()
  })

  it('one mode switch for the test, the quiet line follows the mode', () => {
    renderLauncher()

    expect(
      screen.getByRole('group', { name: 'Practice or mock for this test' })
    ).toBeInTheDocument()
    expect(screen.getByText('3 passages')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Mock' }))

    expect(screen.getByText('60 min')).toBeInTheDocument()
  })
})

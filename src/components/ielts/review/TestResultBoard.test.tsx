import { render, screen, within } from '@testing-library/react'
import { describe, expect, test } from 'vitest'

import { en } from '@/i18n/messages/en'
import type { IeltsSkillResult } from '@/modules/ielts/attempts/testResults'

import { TestResultBoard } from './TestResultBoard'

const result = (overrides: Partial<IeltsSkillResult>): IeltsSkillResult => ({
  attemptId: 'a1',
  band: null,
  counts: null,
  parts: [],
  raw: null,
  skill: 'reading',
  tasks: [],
  total: null,
  ...overrides,
})

const card = (skill: string) =>
  document.querySelector(`[data-result-card="${skill}"]`) as HTMLElement

describe('TestResultBoard', () => {
  test('the overall band, then each skill with its latest result', () => {
    render(
      <TestResultBoard
        messages={en}
        results={{
          listening: result({
            attemptId: 'l1',
            band: 8,
            counts: { correct: 35, wrong: 4, blank: 1 },
            raw: 35,
            skill: 'listening',
            total: 40,
          }),
          reading: result({
            attemptId: 'r1',
            band: 7.5,
            counts: { correct: 34, wrong: 6, blank: 0 },
            raw: 34,
            total: 40,
          }),
        }}
        skills={['listening', 'reading', 'writing']}
        slug="cam-16-4"
        targetBand={7}
      />
    )

    // (8 + 7.5) / 2 = 7.75, which rounds up to 8.
    expect(within(card('overall')).getByText('8.0')).toBeInTheDocument()
    expect(
      within(card('overall')).getByText('2 of 3 skills banded in this test')
    ).toBeInTheDocument()

    const reading = card('reading')
    expect(reading).toHaveAttribute('href', '/ielts/attempts/r1')
    expect(within(reading).getByText('7.5')).toBeInTheDocument()
    expect(within(reading).getByText('34')).toBeInTheDocument()
    expect(within(reading).getByText('6')).toBeInTheDocument()
    // The marks are icons; their words stay for screen readers.
    expect(within(reading).getByText('Wrong').className).toContain('sr-only')
  })

  test('the first skill sits beside a wide Overall, the last one fills its row', () => {
    render(
      <TestResultBoard
        messages={en}
        results={{}}
        skills={['listening', 'reading', 'writing']}
        slug="cam-16-4"
        targetBand={7}
      />
    )

    const order = [...document.querySelectorAll('[data-result-card]')].map(
      element => element.getAttribute('data-result-card')
    )

    expect(order).toEqual(['listening', 'overall', 'reading', 'writing'])
    expect(card('overall').className).toContain('sm:col-span-2')
    expect(card('reading').className).not.toContain('col-span')
    expect(card('writing').className).toContain('sm:col-span-2')
  })

  test('a skill not taken yet opens its runner', () => {
    render(
      <TestResultBoard
        messages={en}
        results={{}}
        skills={['listening', 'reading', 'writing']}
        slug="cam-16-4"
        targetBand={7}
      />
    )

    expect(card('writing')).toHaveAttribute('href', '/ielts/cam-16-4/writing')
    expect(screen.getByText('Start Writing')).toBeInTheDocument()
    expect(within(card('overall')).getByText('-')).toBeInTheDocument()
  })

  test('on the mock board a skill not taken opens its mock', () => {
    render(
      <TestResultBoard
        messages={en}
        mode="mock"
        results={{}}
        skills={['listening', 'reading', 'writing']}
        slug="cam-16-4"
        targetBand={7}
      />
    )

    expect(card('reading')).toHaveAttribute(
      'href',
      '/ielts/cam-16-4/reading/mock'
    )
  })

  test('writing shows each task and says when one is not graded', () => {
    render(
      <TestResultBoard
        messages={en}
        results={{
          writing: result({
            attemptId: 'w1',
            skill: 'writing',
            tasks: [
              { task: 1, band: 6.5 },
              { task: 2, band: null },
            ],
          }),
        }}
        skills={['writing']}
        slug="cam-16-4"
        targetBand={7}
      />
    )

    const writing = card('writing')
    expect(writing).toHaveAttribute('href', '/ielts/attempts/w1')
    expect(within(writing).getByText('6.5')).toBeInTheDocument()
    expect(within(writing).getByText('Not graded yet')).toBeInTheDocument()
  })
})

import { describe, expect, it } from 'vitest'

import { ieltsResultHref, overallOfResults, toSkillResult } from './testResults'

describe('toSkillResult', () => {
  it('counts right, wrong and blank answers of a scored reading attempt', () => {
    expect(
      toSkillResult({
        _id: 'a1',
        skill: 'reading',
        result: {
          raw: 2,
          total: 4,
          band: 8,
          perQuestion: [
            { outcome: 'correct', part: 1 },
            { outcome: 'correct', part: 1 },
            { outcome: 'wrong', part: 2 },
            { outcome: 'blank', part: 2 },
          ],
          perPart: [
            { part: 2, raw: 0, total: 2 },
            { part: 1, raw: 2, total: 2 },
          ],
        },
      })
    ).toEqual({
      attemptId: 'a1',
      skill: 'reading',
      band: 8,
      raw: 2,
      total: 4,
      counts: { correct: 2, wrong: 1, blank: 1 },
      // In part order, whatever order they were stored in.
      parts: [
        { part: 1, raw: 2, total: 2, answered: 2 },
        { part: 2, raw: 0, total: 2, answered: 1 },
      ],
      tasks: [],
    })
  })

  it('marks a part left untouched: every answer blank', () => {
    expect(
      toSkillResult({
        _id: 'a3',
        skill: 'listening',
        result: {
          raw: 1,
          total: 2,
          perQuestion: [
            { outcome: 'correct', part: 1 },
            { outcome: 'blank', part: 2 },
          ],
          perPart: [
            { part: 1, raw: 1, total: 1 },
            { part: 2, raw: 0, total: 1 },
          ],
        },
      }).parts
    ).toEqual([
      { part: 1, raw: 1, total: 1, answered: 1 },
      { part: 2, raw: 0, total: 1, answered: 0 },
    ])
  })

  it('reads the writing band and each task, graded or not', () => {
    expect(
      toSkillResult({
        _id: 'a2',
        skill: 'writing',
        writingBand: null,
        writingFeedback: {
          '1': { status: 'done', band: 6.5 },
          '2': { status: 'pending', band: null },
        },
      })
    ).toMatchObject({
      band: null,
      counts: null,
      tasks: [
        { task: 1, band: 6.5 },
        { task: 2, band: null },
      ],
    })
  })
})

describe('overallOfResults', () => {
  const result = (band: number | null) => ({
    ...toSkillResult({ _id: 'a', skill: 'reading' }),
    band,
  })

  it('rounds the mean of the banded skills the IELTS way', () => {
    expect(
      overallOfResults({
        listening: result(8),
        reading: result(7.5),
        writing: result(null),
      })
    ).toBe(8)
    expect(
      overallOfResults({ listening: result(6), reading: result(6.5) })
    ).toBe(6.5)
  })

  it('is null until a skill has a band', () => {
    expect(overallOfResults({})).toBeNull()
    expect(overallOfResults({ writing: result(null) })).toBeNull()
  })
})

describe('ieltsResultHref', () => {
  it('sends a test attempt to the board of its mode and a drill to its own result', () => {
    expect(
      ieltsResultHref({
        id: 'a1',
        mode: 'practice',
        testSlug: 'ielts-16-test-4',
      })
    ).toBe('/ielts/ielts-16-test-4/result')
    expect(
      ieltsResultHref({ id: 'a1', mode: 'mock', testSlug: 'ielts-16-test-4' })
    ).toBe('/ielts/ielts-16-test-4/result?mode=mock')
    expect(ieltsResultHref({ id: 'a1', mode: 'drill', testSlug: '' })).toBe(
      '/ielts/attempts/a1'
    )
  })
})

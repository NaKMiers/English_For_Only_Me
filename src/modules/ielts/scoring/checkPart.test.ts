import { describe, expect, it } from 'vitest'

import { IELTS_SAMPLE_TEST } from '../fixtures/sampleTest'
import { buildAnswerKey, sectionsInScope } from './answerKey'
import { answerKeyForPart, checkPartAnswers } from './checkPart'

const key = buildAnswerKey(
  sectionsInScope(IELTS_SAMPLE_TEST.sections, 'listening', null)
)

describe('checkPartAnswers', () => {
  it('grades only the asked part, from the answers on screen', () => {
    const [first, second] = key.questions.filter(item => item.part === 1)
    const other = key.questions.find(item => item.part === 2)!
    const result = checkPartAnswers(key, 1, {
      [first.number]: first.accepted[0],
      [second.number]: 'definitely not this',
      // Right, but in another part: it must not count here.
      [other.number]: other.accepted[0],
    })
    const partOne = answerKeyForPart(key, 1)

    expect(result.part).toBe(1)
    expect(result.raw).toBe(1)
    expect(result.total).toBe(
      partOne.questions.length +
        partOne.groups.reduce((sum, group) => sum + group.numbers.length, 0)
    )
    expect(result.questions.map(item => item.number)).not.toContain(
      other.number
    )
    expect(result.questions.find(item => item.number === first.number)).toEqual(
      {
        accepted: first.accepted,
        number: first.number,
        outcome: 'correct',
        overLimit: false,
      }
    )
    expect(
      result.questions.find(item => item.number === second.number)?.outcome
    ).toBe('wrong')
  })

  it('marks every unanswered question of the part blank', () => {
    const result = checkPartAnswers(key, 3, {})

    expect(result.raw).toBe(0)
    expect(result.questions.every(item => item.outcome === 'blank')).toBe(true)
  })
})

describe('answerKeyForPart', () => {
  it('keeps the choose-N groups of the part with its questions', () => {
    const part = key.groups[0].part
    const scoped = answerKeyForPart(key, part)

    expect(scoped.groups.length).toBeGreaterThan(0)
    expect(scoped.groups.every(group => group.part === part)).toBe(true)
    expect(scoped.questions.every(item => item.part === part)).toBe(true)
  })
})

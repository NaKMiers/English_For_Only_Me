import { describe, expect, it } from 'vitest'

import { type IeltsQuestionEntry, numbersSharingAnswer } from './questionIndex'

const entry = (number: number, setStart: number | null = null) =>
  ({
    number,
    part: 1,
    sectionKey: 'listening-1',
    setStart,
  }) as IeltsQuestionEntry

// Questions 1-3 are notes, 4 and 5 one choose-TWO set stored under 4.
const index = [entry(1), entry(2), entry(3), entry(4, 4), entry(5, 4)]

describe('numbersSharingAnswer', () => {
  it('is the question alone: editing one note leaves the other marks', () => {
    expect(numbersSharingAnswer(index, 2)).toEqual([2])
  })

  it('is the whole set for a choose-TWO group, which shares one answer', () => {
    expect(numbersSharingAnswer(index, 4)).toEqual([4, 5])
    expect(numbersSharingAnswer(index, 5)).toEqual([4, 5])
  })

  it('falls back to the number itself when it is not in the index', () => {
    expect(numbersSharingAnswer(index, 99)).toEqual([99])
  })
})

import { describe, expect, test } from 'vitest'

import { pickRunStage, runPercent } from './runJourney'

describe('runPercent', () => {
  test('rounds down and stays within 0-100', () => {
    expect(runPercent(1, 3)).toBe(33)
    expect(runPercent(5, 3)).toBe(100)
    expect(runPercent(2, 0)).toBe(0)
  })
})

describe('pickRunStage', () => {
  test('nothing done yet is the start', () => {
    expect(pickRunStage(0, 76)).toBe('start')
    expect(pickRunStage(0, 0)).toBe('start')
  })

  test('climbs through the quarters', () => {
    expect(pickRunStage(10, 76)).toBe('warmup')
    expect(pickRunStage(20, 76)).toBe('rolling')
    expect(pickRunStage(40, 76)).toBe('halfway')
  })

  test('the last tenth (at least 3 sentences) is the final push', () => {
    expect(pickRunStage(68, 76)).toBe('almost')
    expect(pickRunStage(67, 76)).toBe('halfway')
    expect(pickRunStage(7, 10)).toBe('almost')
  })

  test('every sentence done is done', () => {
    expect(pickRunStage(76, 76)).toBe('done')
  })
})

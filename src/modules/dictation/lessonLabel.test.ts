import { describe, expect, test } from 'vitest'

import { camLabelFromPublicId, ieltsLessonLabel } from './lessonLabel'

describe('ieltsLessonLabel', () => {
  test('Cam sections count four parts per test', () => {
    expect(ieltsLessonLabel('Cam 21 (2026)', 0)).toBe(
      'Cam 21 - Test 1 - Part 1'
    )
    expect(ieltsLessonLabel('Cam 21 (2026)', 5)).toBe(
      'Cam 21 - Test 2 - Part 2'
    )
    expect(ieltsLessonLabel('Cam 3', 15)).toBe('Cam 3 - Test 4 - Part 4')
  })

  test('Recent Actual Test sections start at their first test number', () => {
    expect(ieltsLessonLabel('Recent Actual Test 1 To 8', 0)).toBe(
      'IELTS Recent Actual Test 1 - Part 1'
    )
    expect(ieltsLessonLabel('Recent Actual Test 29 To 34', 5)).toBe(
      'IELTS Recent Actual Test 30 - Part 2'
    )
    expect(ieltsLessonLabel('Recent Actual Test 29 To 34', 23)).toBe(
      'IELTS Recent Actual Test 34 - Part 4'
    )
  })

  test('null past the last test, for other sections and bad orders', () => {
    expect(ieltsLessonLabel('Recent Actual Test 29 To 34', 24)).toBeNull()
    expect(ieltsLessonLabel('Section 1', 0)).toBeNull()
    expect(ieltsLessonLabel('Practice Test 1', 0)).toBeNull()
    expect(ieltsLessonLabel('Cam 21', -1)).toBeNull()
    expect(ieltsLessonLabel('Cam 21', 1.5)).toBeNull()
  })
})

describe('camLabelFromPublicId', () => {
  test('reads the part from the file name', () => {
    expect(
      camLabelFromPublicId(
        'english-for-only-me/dictation/audio/cam21-test-1-part-2'
      )
    ).toBe('Cam 21 - Test 1 - Part 2')
    expect(camLabelFromPublicId('dictation/audio/x3jlozqu2kjmeoe5')).toBeNull()
    expect(camLabelFromPublicId(null)).toBeNull()
  })
})

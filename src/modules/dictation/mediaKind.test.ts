import { describe, expect, test } from 'vitest'

import { getDictationMediaKind, isAudioLesson } from './mediaKind'

describe('getDictationMediaKind', () => {
  test('audio rows play as audio', () => {
    expect(getDictationMediaKind({ sourceType: 'audio' })).toBe('audio')
    expect(isAudioLesson({ sourceType: 'audio' })).toBe(true)
  })

  test('youtube rows play as youtube', () => {
    expect(getDictationMediaKind({ sourceType: 'youtube' })).toBe('youtube')
    expect(isAudioLesson({ sourceType: 'youtube' })).toBe(false)
  })

  test('rows saved before sourceType existed are youtube', () => {
    expect(getDictationMediaKind({ sourceType: null })).toBe('youtube')
    expect(getDictationMediaKind({})).toBe('youtube')
  })
})

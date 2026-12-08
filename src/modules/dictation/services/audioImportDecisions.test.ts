import { describe, expect, test } from 'vitest'

import {
  getAudioFileProblem,
  isOwnAudioUrl,
  parseAudioImportRequest,
  parseAudioReplaceRequest,
} from './audioImportDecisions'

const CLOUD = { cloudName: 'demo-cloud' }
const VALID = {
  title: '  A short story  ',
  audioUrl:
    'https://res.cloudinary.com/demo-cloud/video/upload/v1/english-for-only-me/dictation/audio/abc.mp3',
  audioPublicId: 'english-for-only-me/dictation/audio/abc',
  durationSeconds: 92.6,
  level: 'B1',
}

describe('parseAudioImportRequest', () => {
  test('accepts a file in our dictation folder and trims the title', () => {
    const result = parseAudioImportRequest(VALID, CLOUD)

    expect(result).toEqual({
      ok: true,
      data: {
        ...VALID,
        title: 'A short story',
        durationSeconds: 93,
        level: 'B1',
      },
    })
  })

  test('level is optional', () => {
    const { level: _level, ...rest } = VALID
    const result = parseAudioImportRequest(rest, CLOUD)

    expect(result.ok && result.data.level).toBe(null)
  })

  test('asks for a title when it is blank', () => {
    expect(parseAudioImportRequest({ ...VALID, title: '  ' }, CLOUD)).toEqual({
      ok: false,
      status: 400,
      code: 'audioTitleRequired',
    })
  })

  test.each([
    ['another cloud', { audioUrl: VALID.audioUrl.replace('demo-cloud', 'x') }],
    ['another host', { audioUrl: 'https://evil.example/a.mp3' }],
    ['http', { audioUrl: VALID.audioUrl.replace('https', 'http') }],
    ['an image upload', { audioUrl: VALID.audioUrl.replace('video', 'image') }],
    ['a public id outside the folder', { audioPublicId: 'ielts/audio/abc' }],
    [
      'the old top-level dictation folder',
      {
        audioPublicId: 'dictation/audio/abc',
        audioUrl:
          'https://res.cloudinary.com/demo-cloud/video/upload/v1/dictation/audio/abc.mp3',
      },
    ],
    [
      'a URL for another file than the public id',
      {
        audioUrl:
          'https://res.cloudinary.com/demo-cloud/video/upload/v1/english-for-only-me/dictation/audio/other.mp3',
      },
    ],
    ['a URL with a query', { audioUrl: `${VALID.audioUrl}?x=1` }],
    ['a negative duration', { durationSeconds: -1 }],
    ['an unknown level', { level: 'D1' }],
    ['an extra field', { status: 'ready' }],
  ])('rejects %s', (_name, override) => {
    expect(parseAudioImportRequest({ ...VALID, ...override }, CLOUD)).toEqual({
      ok: false,
      status: 400,
      code: 'audioFileInvalid',
    })
  })

  test('rejects a body that is not an object', () => {
    expect(parseAudioImportRequest(null, CLOUD).ok).toBe(false)
  })
})

describe('isOwnAudioUrl', () => {
  test('rejects garbage', () => {
    expect(
      isOwnAudioUrl(
        'not a url',
        'demo-cloud',
        'english-for-only-me/dictation/audio/a'
      )
    ).toBe(false)
  })

  test('accepts a delivery URL without a version segment', () => {
    expect(
      isOwnAudioUrl(
        'https://res.cloudinary.com/demo-cloud/video/upload/english-for-only-me/dictation/audio/a.m4a',
        'demo-cloud',
        'english-for-only-me/dictation/audio/a'
      )
    ).toBe(true)
  })
})

describe('getAudioFileProblem', () => {
  test('accepts mp3 and m4a', () => {
    expect(
      getAudioFileProblem({ name: 'a.mp3', size: 1000, type: 'audio/mpeg' })
    ).toBe(null)
    expect(getAudioFileProblem({ name: 'b.M4A', size: 1000, type: '' })).toBe(
      null
    )
  })

  test('rejects other types', () => {
    expect(
      getAudioFileProblem({ name: 'a.wav', size: 1000, type: 'audio/wav' })
    ).toBe('type')
    expect(
      getAudioFileProblem({
        name: 'a.pdf',
        size: 1000,
        type: 'application/pdf',
      })
    ).toBe('type')
  })

  test('rejects empty and oversized files', () => {
    expect(
      getAudioFileProblem({ name: 'a.mp3', size: 0, type: 'audio/mpeg' })
    ).toBe('size')
    expect(
      getAudioFileProblem({
        name: 'a.mp3',
        size: 50 * 1024 * 1024 + 1,
        type: 'audio/mpeg',
      })
    ).toBe('size')
  })
})

describe('parseAudioReplaceRequest', () => {
  const { title: _title, level: _level, ...file } = VALID

  test('accepts the new file alone', () => {
    expect(parseAudioReplaceRequest(file, CLOUD)).toEqual({
      ok: true,
      data: { ...file, durationSeconds: 93 },
    })
  })

  test('applies the same file rules as an import', () => {
    expect(
      parseAudioReplaceRequest(
        { ...file, audioPublicId: 'english-for-only-me/dictation/audio/other' },
        CLOUD
      ).ok
    ).toBe(false)
    expect(parseAudioReplaceRequest({ ...file, title: 'x' }, CLOUD).ok).toBe(
      false
    )
    expect(parseAudioReplaceRequest(null, CLOUD).ok).toBe(false)
  })
})

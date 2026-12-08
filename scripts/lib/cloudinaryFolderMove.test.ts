import { describe, expect, test } from 'vitest'

import {
  collectStrings,
  FOLDER_MOVES,
  type MovedAsset,
  rewriteStoredValue,
} from './cloudinaryFolderMove'

const CLOUD = 'demo-cloud'
const BASE = `https://res.cloudinary.com/${CLOUD}`

const MOVED: Record<string, MovedAsset> = {
  'english-for-only-me/ielts/audio/a1': {
    publicId: 'english-for-only-me/ielts/audio/a1',
    resourceType: 'video',
    version: 222,
    format: 'mp3',
  },
  'english-for-only-me/ielts/images/i1': {
    publicId: 'english-for-only-me/ielts/images/i1',
    resourceType: 'image',
    version: 333,
    format: 'png',
  },
}

const lookup = (id: string) => MOVED[id]

describe('rewriteStoredValue', () => {
  test('moves every old folder under the app root', () => {
    expect(FOLDER_MOVES.map(move => move.to)).toEqual([
      'english-for-only-me/dictation/audio/',
      'english-for-only-me/ielts/audio/',
      'english-for-only-me/ielts/images/',
    ])
  })

  test('rewrites a bare public id', () => {
    expect(rewriteStoredValue('ielts/audio/a1', CLOUD, lookup)).toEqual({
      kind: 'rewrite',
      value: 'english-for-only-me/ielts/audio/a1',
      oldPublicId: 'ielts/audio/a1',
    })
  })

  test('rewrites a plain URL with the new version', () => {
    expect(
      rewriteStoredValue(
        `${BASE}/video/upload/v111/ielts/audio/a1.mp3`,
        CLOUD,
        lookup
      )
    ).toMatchObject({
      kind: 'rewrite',
      value: `${BASE}/video/upload/v222/english-for-only-me/ielts/audio/a1.mp3`,
    })
  })

  test('points an eager f_mp3 URL at the original mp3 (no transformation)', () => {
    expect(
      rewriteStoredValue(
        `${BASE}/video/upload/f_mp3/v111/ielts/audio/a1.mp3`,
        CLOUD,
        lookup
      )
    ).toEqual({
      kind: 'rewrite',
      value: `${BASE}/video/upload/v222/english-for-only-me/ielts/audio/a1.mp3`,
      oldPublicId: 'ielts/audio/a1',
      dropped: 'f_mp3',
    })
  })

  test('rewrites an image URL', () => {
    expect(
      rewriteStoredValue(
        `${BASE}/image/upload/v9/ielts/images/i1.png`,
        CLOUD,
        lookup
      )
    ).toMatchObject({
      kind: 'rewrite',
      value: `${BASE}/image/upload/v333/english-for-only-me/ielts/images/i1.png`,
    })
  })

  test('asks for a rename while the asset is still at its old id', () => {
    expect(
      rewriteStoredValue('dictation/audio/x', CLOUD, lookup)
    ).toMatchObject({
      kind: 'needsRename',
      oldPublicId: 'dictation/audio/x',
    })
  })

  test('refuses a URL that would need a new transformation', () => {
    expect(
      rewriteStoredValue(
        `${BASE}/image/upload/w_200/v9/ielts/images/i1.png`,
        CLOUD,
        lookup
      ).kind
    ).toBe('unsupported')
    expect(
      rewriteStoredValue(
        `${BASE}/image/upload/v9/ielts/images/i1.jpg`,
        CLOUD,
        lookup
      ).kind
    ).toBe('unsupported')
  })

  test('leaves other clouds, other folders and moved values alone', () => {
    for (const value of [
      'https://res.cloudinary.com/other/video/upload/v1/ielts/audio/a1.mp3',
      `${BASE}/image/upload/v1/english-for-only-me/topic-thumbnails/t.jpg`,
      'english-for-only-me/ielts/audio/a1',
      `${BASE}/video/upload/v222/english-for-only-me/ielts/audio/a1.mp3`,
      'cookmate/recipes/r1',
      'Listen to ielts/audio/ in the notes',
    ])
      expect(rewriteStoredValue(value, CLOUD, lookup).kind).toBe('none')
  })
})

describe('collectStrings', () => {
  test('gives dotted $set paths through arrays', () => {
    expect(
      collectStrings({
        sections: [{ listening: { audio: { url: 'u', durationSec: 3 } } }],
        createdAt: new Date(0),
      })
    ).toEqual([{ path: 'sections.0.listening.audio.url', value: 'u' }])
  })
})

import { describe, expect, test } from 'vitest'

import { decideYoutubeUrlIndexAction } from './dictationAudioIndex'

const ID_INDEX = { key: { _id: 1 }, name: '_id_' }

describe('decideYoutubeUrlIndexAction', () => {
  test('replaces the old full unique index', () => {
    expect(
      decideYoutubeUrlIndexAction([
        ID_INDEX,
        { key: { youtubeUrl: 1 }, name: 'youtubeUrl_1', unique: true },
      ])
    ).toBe('replace')
  })

  test('skips a database that is already migrated', () => {
    expect(
      decideYoutubeUrlIndexAction([
        ID_INDEX,
        {
          key: { youtubeUrl: 1 },
          name: 'youtubeUrl_1',
          partialFilterExpression: { youtubeUrl: { $type: 'string' } },
          unique: true,
        },
      ])
    ).toBe('skip')
  })

  test('creates the index on a fresh collection', () => {
    expect(decideYoutubeUrlIndexAction([ID_INDEX])).toBe('create')
    expect(decideYoutubeUrlIndexAction([])).toBe('create')
  })

  test('replaces a partial index that lost its unique flag', () => {
    expect(
      decideYoutubeUrlIndexAction([
        {
          key: { youtubeUrl: 1 },
          name: 'youtubeUrl_1',
          partialFilterExpression: { youtubeUrl: { $type: 'string' } },
        },
      ])
    ).toBe('replace')
  })
})

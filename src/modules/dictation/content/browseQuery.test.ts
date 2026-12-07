import { describe, expect, it } from 'vitest'

import {
  buildBrowseHref,
  buildVideoMongoFilter,
  buildVideoMongoSort,
  isBrowseQueryActive,
  paginate,
  parseBrowseQuery,
} from './browseQuery'

describe('parseBrowseQuery', () => {
  it('defaults cleanly and coerces arrays to the first value', () => {
    expect(parseBrowseQuery({})).toEqual({
      search: '',
      level: null,
      media: null,
      sort: 'order',
      page: 1,
    })
    expect(
      parseBrowseQuery({ search: ['hi', 'x'], page: ['3'] })
    ).toMatchObject({
      search: 'hi',
      page: 3,
    })
  })

  it('rejects invalid level/sort/page', () => {
    const q = parseBrowseQuery({ level: 'Z9', sort: 'bogus', page: '-2' })
    expect(q.level).toBeNull()
    expect(q.sort).toBe('order')
    expect(q.page).toBe(1)
  })

  it('accepts valid CEFR level and sort', () => {
    const q = parseBrowseQuery({ level: 'B1', sort: 'title', page: '2' })
    expect(q).toEqual({
      search: '',
      level: 'B1',
      media: null,
      sort: 'title',
      page: 2,
    })
  })

  it('accepts video and audio, and drops anything else', () => {
    expect(parseBrowseQuery({ media: 'audio' }).media).toBe('audio')
    expect(parseBrowseQuery({ media: ['video', 'audio'] }).media).toBe('video')
    expect(parseBrowseQuery({ media: 'podcast' }).media).toBeNull()
  })
})

describe('isBrowseQueryActive', () => {
  it('is active only with a search or level', () => {
    expect(isBrowseQueryActive(parseBrowseQuery({}))).toBe(false)
    expect(isBrowseQueryActive(parseBrowseQuery({ sort: 'title' }))).toBe(false)
    expect(isBrowseQueryActive(parseBrowseQuery({ search: 'a' }))).toBe(true)
    expect(isBrowseQueryActive(parseBrowseQuery({ level: 'A1' }))).toBe(true)
    expect(isBrowseQueryActive(parseBrowseQuery({ media: 'audio' }))).toBe(true)
  })
})

describe('buildVideoMongoFilter', () => {
  it('escapes regex metacharacters in search', () => {
    const filter = buildVideoMongoFilter(parseBrowseQuery({ search: 'a.b*c' }))
    expect(filter.title).toEqual({ $regex: 'a\\.b\\*c', $options: 'i' })
  })

  it('adds level and omits empty search', () => {
    expect(buildVideoMongoFilter(parseBrowseQuery({ level: 'C1' }))).toEqual({
      level: 'C1',
    })
  })
})

describe('buildVideoMongoFilter media', () => {
  it('lists only audio lessons', () => {
    expect(buildVideoMongoFilter(parseBrowseQuery({ media: 'audio' }))).toEqual(
      { sourceType: 'audio' }
    )
  })

  it('counts rows without a sourceType as videos', () => {
    expect(buildVideoMongoFilter(parseBrowseQuery({ media: 'video' }))).toEqual(
      { sourceType: { $ne: 'audio' } }
    )
  })
})

describe('buildVideoMongoSort', () => {
  it('maps sort keys', () => {
    expect(buildVideoMongoSort(parseBrowseQuery({ sort: 'oldest' }))).toEqual({
      createdAt: 1,
    })
    expect(buildVideoMongoSort(parseBrowseQuery({ sort: 'title' }))).toEqual({
      title: 1,
    })
    expect(buildVideoMongoSort(parseBrowseQuery({}))).toEqual({
      order: 1,
      createdAt: -1,
    })
  })
})

describe('paginate', () => {
  it('computes skip and bounds, clamping the page', () => {
    expect(paginate(1, 45, 20)).toMatchObject({
      totalPages: 3,
      skip: 0,
      hasPrev: false,
      hasNext: true,
    })
    expect(paginate(3, 45, 20)).toMatchObject({ skip: 40, hasNext: false })
    expect(paginate(99, 45, 20)).toMatchObject({ page: 3, skip: 40 })
    expect(paginate(1, 0, 20)).toMatchObject({ totalPages: 1, hasNext: false })
  })
})

describe('buildBrowseHref', () => {
  const base = parseBrowseQuery({})

  it('page 2 keeps sort=newest', () => {
    expect(
      buildBrowseHref('/dictation/news', { ...base, sort: 'newest' }, 2)
    ).toBe('/dictation/news?sort=newest&page=2')
  })

  it('leaves the default sort and page 1 out of the URL', () => {
    expect(buildBrowseHref('/dictation/news', base, 1)).toBe('/dictation/news')
    expect(
      buildBrowseHref('/dictation/news', { ...base, search: 'cat' }, 3)
    ).toBe('/dictation/news?search=cat&page=3')
  })

  it('keeps the media filter on every page', () => {
    expect(
      buildBrowseHref('/dictation/news', { ...base, media: 'audio' }, 2)
    ).toBe('/dictation/news?media=audio&page=2')
  })
})

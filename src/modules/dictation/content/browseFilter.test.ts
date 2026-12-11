import { describe, expect, test } from 'vitest'

import {
  filterLessons,
  isBrowseFilterActive,
  normalizeSearchText,
  type BrowseFilter,
} from './browseFilter'

const NO_FILTER: BrowseFilter = { search: '', level: null, media: null }

function lesson(
  title: string,
  extra: { label?: string; level?: string; mediaKind?: string } = {}
) {
  return {
    title,
    label: extra.label ?? null,
    level: extra.level ?? null,
    mediaKind: extra.mediaKind ?? 'audio',
  }
}

const groups = [
  {
    videos: [
      lesson('Beginner Sailing Course Inquiry', {
        label: 'Cam 21 - Test 1 - Part 1',
        level: 'B1',
      }),
      lesson('Children’s Cot Safety Review', {
        label: 'Cam 21 - Test 2 - Part 1',
        level: 'B2',
      }),
    ],
  },
  {
    videos: [
      lesson('How to study', { level: 'C1', mediaKind: 'youtube' }),
      lesson('Moving to the United States', {
        label: 'IELTS Recent Actual Test 29 - Part 1',
        level: 'B1',
      }),
    ],
  },
]

function titles(filter: Partial<BrowseFilter>) {
  return filterLessons(groups, { ...NO_FILTER, ...filter }).map(l => l.title)
}

describe('filterLessons', () => {
  test('no filter keeps every lesson in course order', () => {
    expect(titles({})).toEqual([
      'Beginner Sailing Course Inquiry',
      'Children’s Cot Safety Review',
      'How to study',
      'Moving to the United States',
    ])
  })

  test('search matches the label and the title, words in any order', () => {
    expect(titles({ search: 'test 2 cam 21' })).toEqual([
      'Children’s Cot Safety Review',
    ])
    expect(titles({ search: 'SAILING' })).toEqual([
      'Beginner Sailing Course Inquiry',
    ])
    expect(titles({ search: 'cam21' })).toHaveLength(2)
    expect(titles({ search: 'childrens cot' })).toEqual([
      'Children’s Cot Safety Review',
    ])
    expect(titles({ search: 'recent 29' })).toEqual([
      'Moving to the United States',
    ])
    expect(titles({ search: 'nothing like this' })).toEqual([])
  })

  test('a number counts with the word before it', () => {
    // "part 1" is not "Test 1 - Part 2"; "test 2" is not "Cam 21".
    expect(titles({ search: 'part 1' })).toHaveLength(3)
    expect(titles({ search: 'test 1 part 1' })).toEqual([
      'Beginner Sailing Course Inquiry',
    ])
    expect(titles({ search: 'test 2 part' })).toEqual([
      'Children’s Cot Safety Review',
    ])
    // Still typing "test 2": Test 29 may be what comes next.
    expect(titles({ search: 'test 2' })).toEqual([
      'Children’s Cot Safety Review',
      'Moving to the United States',
    ])
    // The last number is still being typed: "cam 2" already finds Cam 21.
    expect(titles({ search: 'cam 2' })).toHaveLength(2)
  })

  test('level and lesson type narrow the list', () => {
    expect(titles({ level: 'B1' })).toEqual([
      'Beginner Sailing Course Inquiry',
      'Moving to the United States',
    ])
    expect(titles({ media: 'video' })).toEqual(['How to study'])
    expect(titles({ media: 'audio', level: 'B2' })).toEqual([
      'Children’s Cot Safety Review',
    ])
  })
})

describe('normalizeSearchText', () => {
  test('drops accents, case and punctuation', () => {
    expect(normalizeSearchText('  Café – Déjà  Vu! ')).toBe('cafe deja vu')
  })
})

describe('isBrowseFilterActive', () => {
  test('blank search alone is not a filter', () => {
    expect(isBrowseFilterActive({ ...NO_FILTER, search: '  ' })).toBe(false)
    expect(isBrowseFilterActive({ ...NO_FILTER, media: 'audio' })).toBe(true)
  })
})

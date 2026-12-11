import type { DictationLevel } from '@/modules/dictation/levels'

/** Which lessons to list: `null` is both kinds. */
export type BrowseMedia = 'video' | 'audio'

/** What the topic page's toolbar narrows the lessons by. */
export interface BrowseFilter {
  search: string
  level: DictationLevel | null
  media: BrowseMedia | null
}

/** The fields of a browse card the filter reads. */
export interface FilterableLesson {
  title: string
  label?: string | null
  level: string | null
  mediaKind: string
}

export function isBrowseFilterActive(filter: BrowseFilter): boolean {
  return (
    filter.search.trim() !== '' ||
    filter.level !== null ||
    filter.media !== null
  )
}

// Lowercase, accents dropped, anything but letters and digits as one space:
// "Children’s Cot" and "childrens cot" read the same.
export function normalizeSearchText(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{M}+/gu, '')
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
}

const NUMBER = /^\d+$/

/**
 * One piece of a search: a word, a number, or a word with the number typed
 * after it ("part 1", "cam 21"), which belong together.
 */
interface SearchPart {
  word: string | null
  number: string | null
}

function splitSearch(query: string): SearchPart[] {
  const parts: SearchPart[] = []

  for (const token of query ? query.split(' ') : []) {
    const last = parts.at(-1)

    if (NUMBER.test(token) && last?.word && last.number === null)
      last.number = token
    else if (NUMBER.test(token)) parts.push({ word: null, number: token })
    else parts.push({ word: token, number: null })
  }

  return parts
}

// The last part is still being typed, so its end only has to be a prefix:
// "cam 2" already shows Cam 20 and Cam 21. Earlier numbers match whole.
function matchesPart(part: SearchPart, words: string[], typing: boolean) {
  const sameNumber = (word: string, number: string) =>
    typing ? word.startsWith(number) : word === number

  if (part.word === null)
    return words.some(
      word => NUMBER.test(word) && sameNumber(word, part.number ?? '')
    )

  return words.some((word, index) => {
    if (!word.startsWith(part.word ?? '')) return false
    if (part.number === null) return true

    // The number that follows the word: "part 1" is not "Test 1 - Part 2".
    const following = words.slice(index + 1).find(next => NUMBER.test(next))

    return following !== undefined && sameNumber(following, part.number)
  })
}

/**
 * A matcher for one search text, over the lesson's label and title. Every
 * part must match, in any order ("test 2 cam 21" finds "Cam 21 - Test 2 -
 * Part 1"); a number counts with the word before it, so "part 1" skips
 * "Test 1 - Part 2". Spacing does not matter either ("cam21" finds "Cam 21").
 */
export function createLessonMatcher(filter: BrowseFilter) {
  const query = normalizeSearchText(filter.search)
  const parts = splitSearch(query)
  const compactQuery = query.replace(/ /g, '')

  return (lesson: FilterableLesson): boolean => {
    if (filter.level && lesson.level !== filter.level) return false
    if (filter.media === 'audio' && lesson.mediaKind !== 'audio') return false
    if (filter.media === 'video' && lesson.mediaKind === 'audio') return false
    if (parts.length === 0) return true

    const text = normalizeSearchText(`${lesson.label ?? ''} ${lesson.title}`)
    const words = text.split(' ')

    return (
      parts.every((part, index) =>
        matchesPart(part, words, index === parts.length - 1)
      ) || text.replace(/ /g, '').includes(compactQuery)
    )
  }
}

/**
 * The lessons of every section that pass the filter, as one flat list in
 * course order (sections in order, lessons in order within each).
 */
export function filterLessons<T extends FilterableLesson>(
  groups: readonly { videos: readonly T[] }[],
  filter: BrowseFilter
): T[] {
  const matches = createLessonMatcher(filter)

  return groups.flatMap(group => group.videos.filter(matches))
}

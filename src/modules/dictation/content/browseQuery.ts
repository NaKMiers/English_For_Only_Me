import {
  isDictationLevel,
  type DictationLevel,
} from '@/modules/dictation/levels'

export type BrowseSort = 'order' | 'newest' | 'oldest' | 'title'

/** Which lessons to list: `null` is both kinds. */
export type BrowseMedia = 'video' | 'audio'

const MEDIA: BrowseMedia[] = ['video', 'audio']

export interface BrowseQuery {
  search: string
  level: DictationLevel | null
  media: BrowseMedia | null
  sort: BrowseSort
  page: number
}

export const BROWSE_PAGE_SIZE = 20

/** The sort a bare URL means; it is left out of links. */
export const DEFAULT_BROWSE_SORT: BrowseSort = 'order'

const SORTS: BrowseSort[] = ['order', 'newest', 'oldest', 'title']

/** Parse raw (string | string[] | undefined) search params into a clean query. */
export function parseBrowseQuery(params: {
  search?: string | string[]
  level?: string | string[]
  media?: string | string[]
  sort?: string | string[]
  page?: string | string[]
}): BrowseQuery {
  const first = (v: string | string[] | undefined) =>
    (Array.isArray(v) ? v[0] : v)?.trim() ?? ''

  const levelRaw = first(params.level)
  const mediaRaw = first(params.media)
  const sortRaw = first(params.sort)
  const pageNum = Number.parseInt(first(params.page), 10)

  return {
    search: first(params.search).slice(0, 100),
    level: isDictationLevel(levelRaw) ? levelRaw : null,
    media: (MEDIA as string[]).includes(mediaRaw)
      ? (mediaRaw as BrowseMedia)
      : null,
    sort: (SORTS as string[]).includes(sortRaw)
      ? (sortRaw as BrowseSort)
      : DEFAULT_BROWSE_SORT,
    page: Number.isFinite(pageNum) && pageNum > 0 ? pageNum : 1,
  }
}

/**
 * URL for one page of a browse query: keeps search, level and any sort that
 * is not the default, so page 2 of a "newest" search stays sorted by newest.
 */
export function buildBrowseHref(
  basePath: string,
  query: BrowseQuery,
  page: number
): string {
  const params = new URLSearchParams()
  if (query.search) params.set('search', query.search)
  if (query.level) params.set('level', query.level)
  if (query.media) params.set('media', query.media)
  if (query.sort !== DEFAULT_BROWSE_SORT) params.set('sort', query.sort)
  if (page > 1) params.set('page', String(page))
  const qs = params.toString()
  return qs ? `${basePath}?${qs}` : basePath
}

/** True when the user has narrowed results (flat list mode vs accordion). */
export function isBrowseQueryActive(query: BrowseQuery): boolean {
  return query.search !== '' || query.level !== null || query.media !== null
}

function escapeRegex(input: string): string {
  return input.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/** Mongo filter fragment for search + level + media (merge into a base filter). */
export function buildVideoMongoFilter(
  query: BrowseQuery
): Record<string, unknown> {
  const filter: Record<string, unknown> = {}
  if (query.level) filter.level = query.level
  // Rows saved before audio lessons have no sourceType: they are videos.
  if (query.media === 'audio') filter.sourceType = 'audio'
  if (query.media === 'video') filter.sourceType = { $ne: 'audio' }
  if (query.search)
    filter.title = { $regex: escapeRegex(query.search), $options: 'i' }

  return filter
}

export function buildVideoMongoSort(
  query: BrowseQuery
): Record<string, 1 | -1> {
  switch (query.sort) {
    case 'order':
      return { order: 1, createdAt: -1 }
    case 'oldest':
      return { createdAt: 1 }
    case 'title':
      return { title: 1 }
    default:
      return { createdAt: -1 }
  }
}

export interface Pagination {
  page: number
  pageSize: number
  total: number
  totalPages: number
  skip: number
  hasPrev: boolean
  hasNext: boolean
}

export function paginate(
  page: number,
  total: number,
  pageSize = BROWSE_PAGE_SIZE
): Pagination {
  const totalPages = Math.max(1, Math.ceil(total / pageSize))
  const clamped = Math.min(Math.max(1, page), totalPages)

  return {
    page: clamped,
    pageSize,
    total,
    totalPages,
    skip: (clamped - 1) * pageSize,
    hasPrev: clamped > 1,
    hasNext: clamped < totalPages,
  }
}

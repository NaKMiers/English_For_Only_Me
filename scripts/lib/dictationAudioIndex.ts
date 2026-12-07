/**
 * The youtubeUrl index before audio lessons was a plain unique index, which
 * treats every missing / null URL as the same value: a second audio lesson
 * would hit E11000. The target is unique among string values only.
 */
export const YOUTUBE_URL_INDEX_NAME = 'youtubeUrl_1'

export const YOUTUBE_URL_PARTIAL_FILTER = {
  youtubeUrl: { $type: 'string' },
} as const

export interface ExistingIndex {
  key: Record<string, unknown>
  name?: string
  partialFilterExpression?: Record<string, unknown>
  unique?: boolean
}

export type YoutubeUrlIndexAction = 'create' | 'replace' | 'skip'

/**
 *   no youtubeUrl_1            -> create the partial index
 *   youtubeUrl_1, no partial   -> replace (drop, then create)
 *   youtubeUrl_1, partial set  -> skip (already migrated)
 */
export function decideYoutubeUrlIndexAction(
  indexes: ExistingIndex[]
): YoutubeUrlIndexAction {
  const current = indexes.find(index => index.name === YOUTUBE_URL_INDEX_NAME)

  if (!current) return 'create'

  const partialType = (
    current.partialFilterExpression?.youtubeUrl as
      { $type?: unknown } | undefined
  )?.$type

  return current.unique && partialType === 'string' ? 'skip' : 'replace'
}

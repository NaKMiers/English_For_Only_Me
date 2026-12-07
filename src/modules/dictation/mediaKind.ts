import type { DictationMediaKind, DictationVideoApiRecord } from './types'

/**
 * The one place that says how a lesson plays. Rows saved before audio lessons
 * existed carry no `sourceType` in some lean reads, and they are all YouTube.
 */
export function getDictationMediaKind(
  video: Pick<DictationVideoApiRecord, 'sourceType'> | { sourceType?: null }
): DictationMediaKind {
  return video.sourceType === 'audio' ? 'audio' : 'youtube'
}

export function isAudioLesson(
  video: Pick<DictationVideoApiRecord, 'sourceType'> | { sourceType?: null }
) {
  return getDictationMediaKind(video) === 'audio'
}

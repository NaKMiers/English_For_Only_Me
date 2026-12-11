import type { DictationVideoRecord } from '@/models/dictation/DictationVideoModel'
import type { DictationLevel } from '@/modules/dictation/levels'

export function toDictationVideoRecord(video: {
  _id: unknown
  sourceType?: DictationVideoRecord['sourceType'] | null
  title: string
  label?: string | null
  youtubeUrl?: string | null
  audioUrl?: string | null
  audioPublicId?: string | null
  sourceUrl?: string | null
  youtubeVideoId?: string | null
  channelTitle?: string | null
  thumbnailUrl?: string | null
  durationSeconds?: number | null
  defaultLanguage?: string
  purpose?: DictationVideoRecord['purpose']
  status: DictationVideoRecord['status']
  transcriptStatus: DictationVideoRecord['transcriptStatus']
  importStatus?: DictationVideoRecord['importStatus']
  importWarning?: string | null
  activeTranscriptId?: unknown
  sentenceCount?: number
  tags?: string[]
  collections?: string[]
  topicId?: unknown
  sectionId?: unknown
  level?: DictationLevel | null
  order?: number
  createdAt: Date
  updatedAt: Date
}): DictationVideoRecord {
  return {
    id: String(video._id),
    sourceType: video.sourceType ?? 'youtube',
    title: video.title,
    label: video.label ?? null,
    youtubeUrl: video.youtubeUrl ?? null,
    youtubeVideoId: video.youtubeVideoId ?? null,
    audioUrl: video.audioUrl ?? null,
    audioPublicId: video.audioPublicId ?? null,
    sourceUrl: video.sourceUrl ?? null,
    channelTitle: video.channelTitle ?? null,
    thumbnailUrl: video.thumbnailUrl ?? null,
    durationSeconds: video.durationSeconds ?? null,
    defaultLanguage: video.defaultLanguage ?? 'en',
    purpose: video.purpose ?? 'ielts-listening',
    status: video.status,
    transcriptStatus: video.transcriptStatus,
    importStatus: video.importStatus ?? 'draft',
    importWarning: video.importWarning ?? null,
    activeTranscriptId: video.activeTranscriptId
      ? String(video.activeTranscriptId)
      : null,
    sentenceCount: video.sentenceCount ?? 0,
    tags: video.tags ?? [],
    collections: video.collections ?? [],
    topicId: video.topicId ? String(video.topicId) : null,
    sectionId: video.sectionId ? String(video.sectionId) : null,
    level: video.level ?? null,
    order: video.order ?? 0,
    createdAt: video.createdAt,
    updatedAt: video.updatedAt,
  }
}

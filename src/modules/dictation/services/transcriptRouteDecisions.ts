import { isAudioLesson } from '@/modules/dictation/mediaKind'
import { transcriptPayloadSchema } from '@/modules/dictation/schemas/transcriptPayloadSchema'
import { normalizeTranscriptSource } from '@/modules/dictation/transcripts/normalizeTranscriptSource'

export function parseTranscriptRequest(body: unknown) {
  const parsed = transcriptPayloadSchema.safeParse(body)

  if (!parsed.success)
    return {
      ok: false,
      status: 400,
      body: {
        message: parsed.error.issues[0]?.message ?? 'Invalid transcript.',
      },
    } as const

  const normalized = normalizeTranscriptSource({
    language: parsed.data.language,
    rawText: parsed.data.rawText,
    sourceType: parsed.data.sourceType,
  })

  if (normalized.qualityStatus === 'blocked')
    return {
      ok: false,
      status: 400,
      body: {
        message: 'Transcript source does not contain usable English text.',
      },
    } as const

  return {
    ok: true,
    data: {
      videoId: parsed.data.videoId,
      role: parsed.data.role,
      rawText: parsed.data.rawText,
      normalized,
    },
  } as const
}

/**
 * Timing gate: an audio lesson has no picture to follow, so every sentence
 * must carry its own time window or Replay has nothing to play. A primary
 * transcript for an audio lesson must therefore be timed (SRT/VTT). Returns
 * the message key to refuse with, or null to go on. YouTube is unchanged.
 */
export function getAudioTranscriptGate({
  qualityFlags,
  role,
  video,
}: {
  qualityFlags: readonly string[]
  role: 'primary' | 'translation'
  video: { sourceType?: 'youtube' | 'audio' | null }
}) {
  if (role !== 'primary' || !isAudioLesson(video)) return null

  return qualityFlags.includes('timed') ? null : 'audioNeedsTimedTranscript'
}

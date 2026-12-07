import {
  audioImportPayloadSchema,
  audioReplacePayloadSchema,
  DICTATION_AUDIO_EXTENSIONS,
  DICTATION_AUDIO_FOLDER,
  DICTATION_AUDIO_MAX_BYTES,
  DICTATION_AUDIO_MIME_TYPES,
} from '@/modules/dictation/schemas/audioImportPayloadSchema'

export type AudioImportErrorCode = 'audioTitleRequired' | 'audioFileInvalid'

/**
 * Validate an audio lesson create request. The file was uploaded by the admin's
 * browser straight to Cloudinary, so the URL and public id come from the
 * client: both must point at OUR cloud's dictation folder, or a lesson could
 * stream a file from anywhere.
 *
 *   body ──zod──▶ title? ──▶ url host/path is our cloud ──▶ public id in folder
 *     │            │                 │                           │
 *     400          400 title         400 file                    400 file
 */
export function parseAudioImportRequest(
  body: unknown,
  { cloudName }: { cloudName: string }
) {
  const parsed = audioImportPayloadSchema.safeParse(body)

  if (!parsed.success) {
    const titleIssue = parsed.error.issues.some(
      issue => issue.path[0] === 'title'
    )

    return {
      ok: false,
      status: 400,
      code: titleIssue ? 'audioTitleRequired' : 'audioFileInvalid',
    } as const
  }

  const { audioPublicId, audioUrl } = parsed.data

  if (
    !audioPublicId.startsWith(`${DICTATION_AUDIO_FOLDER}/`) ||
    !isOwnAudioUrl(audioUrl, cloudName, audioPublicId)
  )
    return { ok: false, status: 400, code: 'audioFileInvalid' } as const

  return {
    ok: true,
    data: {
      ...parsed.data,
      durationSeconds: Math.round(parsed.data.durationSeconds),
      level: parsed.data.level ?? null,
    },
  } as const
}

function escapeRegex(input: string) {
  return input.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/**
 * True when the URL is exactly the delivery URL of `publicId` on our cloud:
 * `https://res.cloudinary.com/<cloud>/video/upload/[v<version>/]<publicId>.<ext>`.
 * Tying the two together means a lesson cannot stream one file while its
 * purge deletes another.
 */
/**
 * Validate a replace-file request: the same file rules as an import (our
 * cloud, the dictation folder, URL bound to its public id), no title.
 */
export function parseAudioReplaceRequest(
  body: unknown,
  { cloudName }: { cloudName: string }
) {
  const parsed = audioReplacePayloadSchema.safeParse(body)

  if (
    !parsed.success ||
    !parsed.data.audioPublicId.startsWith(`${DICTATION_AUDIO_FOLDER}/`) ||
    !isOwnAudioUrl(parsed.data.audioUrl, cloudName, parsed.data.audioPublicId)
  )
    return { ok: false, status: 400, code: 'audioFileInvalid' } as const

  return {
    ok: true,
    data: {
      ...parsed.data,
      durationSeconds: Math.round(parsed.data.durationSeconds),
    },
  } as const
}

export function isOwnAudioUrl(
  rawUrl: string,
  cloudName: string,
  publicId: string
) {
  try {
    const url = new URL(rawUrl)
    const path = new RegExp(
      `^/${escapeRegex(cloudName)}/video/upload/(?:v\\d+/)?${escapeRegex(publicId)}\\.[a-z0-9]+$`,
      'i'
    )

    return (
      url.protocol === 'https:' &&
      url.hostname === 'res.cloudinary.com' &&
      !url.search &&
      path.test(url.pathname)
    )
  } catch {
    return false
  }
}

export type AudioFileProblem = 'type' | 'size' | null

/** Client-side check before uploading, so a wrong file fails fast. */
export function getAudioFileProblem(file: {
  name: string
  size: number
  type: string
}): AudioFileProblem {
  const name = file.name.toLowerCase()
  const typeOk =
    (DICTATION_AUDIO_MIME_TYPES as readonly string[]).includes(file.type) ||
    DICTATION_AUDIO_EXTENSIONS.some(extension => name.endsWith(extension))

  if (!typeOk) return 'type'
  if (file.size <= 0 || file.size > DICTATION_AUDIO_MAX_BYTES) return 'size'

  return null
}

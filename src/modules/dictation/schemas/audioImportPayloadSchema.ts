import { z } from 'zod'

import { CLOUDINARY_FOLDERS } from '@/lib/cloudinary/folders'
import { DICTATION_LEVELS } from '@/modules/dictation/levels'

/** Folder every dictation audio upload is signed into. */
export const DICTATION_AUDIO_FOLDER = CLOUDINARY_FOLDERS.dictationAudio

/** Browser-side cap on one lesson file (Cloudinary free plan allows 100 MB). */
export const DICTATION_AUDIO_MAX_BYTES = 50 * 1024 * 1024

/** Files the browser plays natively, so no transcode is ever needed. */
export const DICTATION_AUDIO_MIME_TYPES = [
  'audio/mpeg',
  'audio/mp3',
  'audio/mp4',
  'audio/x-m4a',
  'audio/aac',
] as const

export const DICTATION_AUDIO_EXTENSIONS = ['.mp3', '.m4a'] as const

/** The uploaded file, as the browser got it back from Cloudinary. */
const audioFileFields = {
  audioUrl: z.string().trim().url().max(2048),
  audioPublicId: z.string().trim().min(1).max(512),
  durationSeconds: z
    .number()
    .finite()
    .min(0)
    .max(24 * 60 * 60),
}

export const audioImportPayloadSchema = z
  .object({
    title: z.string().trim().min(1).max(240),
    ...audioFileFields,
    level: z.enum(DICTATION_LEVELS).nullable().optional(),
  })
  .strict()

/** Replacing a saved lesson's file: the new file only. */
export const audioReplacePayloadSchema = z.object(audioFileFields).strict()

export type AudioImportPayload = z.infer<typeof audioImportPayloadSchema>

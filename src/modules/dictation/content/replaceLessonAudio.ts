import 'server-only'

import { destroyCloudinaryAsset } from '@/lib/cloudinary/destroyAsset'
import { DictationVideoModel } from '@/models/dictation/DictationVideoModel'
import type { DictationVideoRecord } from '@/models/dictation/DictationVideoModel'
import { toDictationVideoRecord } from '@/modules/dictation/services/dictationVideoRecords'

export interface ReplacementAudio {
  audioPublicId: string
  audioUrl: string
  durationSeconds: number
}

/**
 * Point an audio lesson at a newly uploaded file, then delete the old file.
 *
 *   findOneAndUpdate (returns the row BEFORE the change) ──▶ old public id
 *     └─ not an audio lesson / archived / missing ──▶ null (route: 404)
 *   old id differs from the new one ──▶ destroy it on Cloudinary (best
 *   effort, after the row already points at the new file)
 *
 * Reading the old id from the same atomic update means two replaces racing
 * each delete the file they actually replaced, never the live one.
 * Captions, segments and progress are kept: the admin re-uploads captions if
 * the new recording is timed differently.
 */
export async function replaceLessonAudio(
  videoId: string,
  file: ReplacementAudio,
  { destroyAsset = destroyCloudinaryAsset } = {}
): Promise<DictationVideoRecord | null> {
  const before = await DictationVideoModel.findOneAndUpdate(
    { _id: videoId, sourceType: 'audio', status: { $ne: 'archived' } },
    {
      $set: {
        audioPublicId: file.audioPublicId,
        audioUrl: file.audioUrl,
        durationSeconds: file.durationSeconds,
      },
    },
    { returnDocument: 'before' }
  ).lean()

  if (!before) return null

  const oldPublicId = before.audioPublicId ?? null

  if (oldPublicId && oldPublicId !== file.audioPublicId)
    await destroyAsset(oldPublicId, 'video')

  return toDictationVideoRecord({ ...before, ...file })
}

import 'server-only'

import { createSignature, getCloudinaryConfig } from './cloudinaryConfig'

export type CloudinaryResourceType = 'image' | 'video'

/**
 * Delete one stored file. Best effort by design: a purge has already removed
 * the database row, so a Cloudinary failure only leaves an orphan file behind
 * and must never undo or block the purge. Returns whether Cloudinary said ok.
 * Audio lives under resource type `video` on Cloudinary.
 */
export async function destroyCloudinaryAsset(
  publicId: string,
  resourceType: CloudinaryResourceType,
  {
    fetcher = fetch,
    now = Date.now(),
  }: { fetcher?: typeof fetch; now?: number } = {}
): Promise<boolean> {
  try {
    const config = getCloudinaryConfig()
    const signed = {
      invalidate: 'true',
      public_id: publicId,
      timestamp: Math.floor(now / 1000).toString(),
    }
    const form = new FormData()

    for (const [key, value] of Object.entries(signed)) form.set(key, value)

    form.set('api_key', config.apiKey)
    form.set('signature', createSignature(signed, config.apiSecret))

    const response = await fetcher(
      `https://api.cloudinary.com/v1_1/${config.cloudName}/${resourceType}/destroy`,
      { method: 'POST', body: form }
    )
    const payload = (await response.json().catch(() => ({}))) as {
      result?: string
    }

    // `not found` means it is already gone, which is the goal.
    if (
      response.ok &&
      (payload.result === 'ok' || payload.result === 'not found')
    )
      return true

    console.error('cloudinary destroy failed', {
      publicId,
      status: response.status,
      result: payload.result ?? null,
    })
    return false
  } catch (error) {
    console.error('cloudinary destroy failed', {
      publicId,
      error: error instanceof Error ? error.message : String(error),
    })
    return false
  }
}

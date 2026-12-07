import type { YouTubeImportPayload } from '@/modules/dictation/schemas/youtubeImportPayloadSchema'
import type { DictationVideoApiRecord } from '@/modules/dictation/types'

export const DICTATION_YOUTUBE_IMPORT_API_PATH =
  '/api/dictation/imports/youtube'

interface YouTubeImportResponse {
  alreadyExists: boolean
  video: DictationVideoApiRecord
  warning: string | null
}

/**
 * The server's message (already in the learner's language), or '' when the
 * body has none: the form then shows its own translated fallback.
 */
async function readApiError(response: Response) {
  try {
    const body = (await response.json()) as { message?: unknown }

    if (typeof body.message === 'string') return body.message
  } catch {
    return ''
  }

  return ''
}

export async function importYouTubeVideoApi(
  payload: YouTubeImportPayload,
  input: string = DICTATION_YOUTUBE_IMPORT_API_PATH
) {
  const response = await fetch(input, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
    cache: 'no-store',
  })

  if (!response.ok) throw new Error(await readApiError(response))

  return (await response.json()) as YouTubeImportResponse
}

export const DICTATION_AUDIO_IMPORT_API_PATH = '/api/dictation/imports/audio'
export const DICTATION_UPLOAD_SIGN_API_PATH = '/api/dictation/uploads/sign'

interface SignedAudioUpload {
  apiKey: string
  params: Record<string, string>
  uploadUrl: string
}

export interface UploadedDictationAudio {
  audioPublicId: string
  audioUrl: string
  durationSeconds: number
}

/**
 * Sign on our server, then upload the file straight from the browser to
 * Cloudinary, so a large mp3 never passes through a route handler.
 */
export async function uploadDictationAudioApi(
  file: File,
  { signal }: { signal?: AbortSignal } = {}
): Promise<UploadedDictationAudio> {
  const signResponse = await fetch(DICTATION_UPLOAD_SIGN_API_PATH, {
    method: 'POST',
    cache: 'no-store',
    signal,
  })

  if (!signResponse.ok) throw new Error(await readApiError(signResponse))

  const signed = (await signResponse.json()) as SignedAudioUpload
  const form = new FormData()

  form.set('file', file)
  form.set('api_key', signed.apiKey)

  for (const [key, value] of Object.entries(signed.params)) form.set(key, value)

  const response = await fetch(signed.uploadUrl, {
    method: 'POST',
    body: form,
    signal,
  })
  const payload = (await response.json().catch(() => ({}))) as {
    duration?: number
    public_id?: string
    secure_url?: string
  }

  // Cloudinary's own error text is English and technical: the form shows its
  // translated fallback instead.
  if (!response.ok || !payload.secure_url || !payload.public_id)
    throw new Error('')

  return {
    audioPublicId: payload.public_id,
    audioUrl: payload.secure_url,
    durationSeconds: Number(payload.duration ?? 0),
  }
}

export async function createDictationAudioLessonApi(payload: {
  audioPublicId: string
  audioUrl: string
  durationSeconds: number
  title: string
}) {
  const response = await fetch(DICTATION_AUDIO_IMPORT_API_PATH, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
    cache: 'no-store',
  })

  if (!response.ok) throw new Error(await readApiError(response))

  return (await response.json()) as YouTubeImportResponse
}

export function getDictationAudioReplaceApiPath(videoId: string) {
  return `/api/dictation/videos/${videoId}/audio`
}

/** Point a saved audio lesson at a freshly uploaded file (the old one is deleted). */
export async function replaceDictationAudioApi(
  videoId: string,
  file: UploadedDictationAudio
) {
  const response = await fetch(getDictationAudioReplaceApiPath(videoId), {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(file),
    cache: 'no-store',
  })

  if (!response.ok) throw new Error(await readApiError(response))

  return (await response.json()) as { video: DictationVideoApiRecord }
}

import { NextResponse } from 'next/server'

import { MissingEnvironmentError } from '@/constants/environments'
import { getMessages } from '@/i18n/server'
import { authErrorResponse } from '@/lib/auth/authErrorMessage'
import { requireAdmin } from '@/lib/auth/currentUser'
import { createSignedUploadParams } from '@/lib/cloudinary/uploadAudio'
import { DICTATION_AUDIO_FOLDER } from '@/modules/dictation/schemas/audioImportPayloadSchema'

export const runtime = 'nodejs'

/**
 * Signed params for an admin's browser to upload one dictation audio file
 * straight to Cloudinary (folder `dictation/audio`, no transcode). The body is
 * ignored: the folder and resource type are fixed here, never client-chosen.
 */
export async function POST() {
  const messages = await getMessages()

  try {
    await requireAdmin()

    return NextResponse.json(
      createSignedUploadParams('audio', {
        folder: DICTATION_AUDIO_FOLDER,
        eagerMp3: false,
      })
    )
  } catch (error) {
    const auth = authErrorResponse(error, messages)

    if (auth)
      return NextResponse.json(
        { message: auth.message },
        { status: auth.status }
      )

    if (error instanceof MissingEnvironmentError)
      return NextResponse.json(
        { message: messages.admin.api.uploadNotConfigured },
        { status: 503 }
      )

    console.error('Failed to sign dictation audio upload', error)

    return NextResponse.json(
      { message: messages.admin.api.audioUploadFailed },
      { status: 500 }
    )
  }
}

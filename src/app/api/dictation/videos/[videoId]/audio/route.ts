import { NextResponse } from 'next/server'

import { MissingEnvironmentError } from '@/constants/environments'
import { getMessages } from '@/i18n/server'
import { authErrorResponse } from '@/lib/auth/authErrorMessage'
import { requireAdmin } from '@/lib/auth/currentUser'
import { getCloudinaryConfig } from '@/lib/cloudinary/cloudinaryConfig'
import { connectDatabase } from '@/lib/db/connectDatabase'
import { revalidateDictationCatalog } from '@/lib/db/revalidateCatalog'
import { replaceLessonAudio } from '@/modules/dictation/content/replaceLessonAudio'
import { parseAudioReplaceRequest } from '@/modules/dictation/services/audioImportDecisions'
import { getMissingMongoResponse } from '@/modules/dictation/services/videoRouteDecisions'

export const runtime = 'nodejs'

interface Props {
  params: Promise<{
    videoId: string
  }>
}

function isDuplicateKey(error: unknown) {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    error.code === 11000
  )
}

/**
 * Replace an audio lesson's file with one the admin's browser just uploaded.
 * The old file is deleted from Cloudinary once the lesson points at the new
 * one. Captions and practice data stay.
 */
export async function PUT(request: Request, { params }: Props) {
  const missingMongo = getMissingMongoResponse()

  if (missingMongo)
    return NextResponse.json(missingMongo.body, { status: missingMongo.status })

  const messages = await getMessages()
  const t = messages.admin.api
  const { videoId } = await params

  if (!/^[a-f\d]{24}$/i.test(videoId))
    return NextResponse.json(
      { message: messages.dictation.api.invalidVideoId },
      { status: 400 }
    )

  try {
    await requireAdmin()

    const body = await request.json()
    const parsed = parseAudioReplaceRequest(body, {
      cloudName: getCloudinaryConfig().cloudName,
    })

    if (!parsed.ok)
      return NextResponse.json(
        { message: t[parsed.code] },
        { status: parsed.status }
      )

    await connectDatabase()

    const video = await replaceLessonAudio(videoId, parsed.data)

    if (!video)
      return NextResponse.json(
        { message: messages.dictation.api.videoNotFound },
        { status: 404 }
      )

    revalidateDictationCatalog()

    return NextResponse.json({ video })
  } catch (error) {
    if (error instanceof SyntaxError)
      return NextResponse.json({ message: t.invalidJson }, { status: 400 })

    const auth = authErrorResponse(error, messages)

    if (auth)
      return NextResponse.json(
        { message: auth.message },
        { status: auth.status }
      )

    if (isDuplicateKey(error))
      return NextResponse.json(
        { message: t.audioAlreadySaved },
        { status: 409 }
      )

    if (error instanceof MissingEnvironmentError)
      return NextResponse.json(
        { message: t.uploadNotConfigured },
        { status: 503 }
      )

    console.error('Failed to replace dictation lesson audio', error)

    return NextResponse.json({ message: t.audioReplaceFailed }, { status: 500 })
  }
}

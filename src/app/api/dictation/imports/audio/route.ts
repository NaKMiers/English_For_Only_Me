import { NextResponse } from 'next/server'

import { MissingEnvironmentError } from '@/constants/environments'
import { getMessages } from '@/i18n/server'
import { authErrorResponse } from '@/lib/auth/authErrorMessage'
import { requireAdmin } from '@/lib/auth/currentUser'
import { getCloudinaryConfig } from '@/lib/cloudinary/cloudinaryConfig'
import { connectDatabase } from '@/lib/db/connectDatabase'
import { revalidateDictationCatalog } from '@/lib/db/revalidateCatalog'
import { DictationVideoModel } from '@/models/dictation/DictationVideoModel'
import { parseAudioImportRequest } from '@/modules/dictation/services/audioImportDecisions'
import { toDictationVideoRecord } from '@/modules/dictation/services/dictationVideoRecords'
import { getMissingMongoResponse } from '@/modules/dictation/services/videoRouteDecisions'
import { DEFAULT_DICTATION_LANGUAGE } from '@/modules/dictation/translations/languages'

export const runtime = 'nodejs'

/** The index a duplicate-key error hit, from Mongo's `keyPattern`. */
function duplicateKeyField(error: unknown) {
  if (
    typeof error !== 'object' ||
    error === null ||
    !('code' in error) ||
    error.code !== 11000
  )
    return null

  const pattern =
    'keyPattern' in error && typeof error.keyPattern === 'object'
      ? (error.keyPattern as Record<string, unknown> | null)
      : null

  return Object.keys(pattern ?? {})[0] ?? 'unknown'
}

/**
 * Create an audio lesson from a file the admin's browser already uploaded to
 * Cloudinary. The lesson starts like a YouTube import (`needsTranscript`), and
 * the same caption step then makes it practisable.
 */
export async function POST(request: Request) {
  const missingMongo = getMissingMongoResponse()

  if (missingMongo)
    return NextResponse.json(missingMongo.body, { status: missingMongo.status })

  const messages = await getMessages()
  const t = messages.admin.api

  try {
    await requireAdmin()

    const body = await request.json()
    const parsed = parseAudioImportRequest(body, {
      cloudName: getCloudinaryConfig().cloudName,
    })

    if (!parsed.ok)
      return NextResponse.json(
        { message: t[parsed.code] },
        { status: parsed.status }
      )

    await connectDatabase()

    const video = await DictationVideoModel.create({
      sourceType: 'audio',
      title: parsed.data.title,
      youtubeUrl: null,
      youtubeVideoId: null,
      audioUrl: parsed.data.audioUrl,
      audioPublicId: parsed.data.audioPublicId,
      durationSeconds: parsed.data.durationSeconds,
      level: parsed.data.level,
      defaultLanguage: DEFAULT_DICTATION_LANGUAGE,
      status: 'needsTranscript',
      transcriptStatus: 'manualNeeded',
      importStatus: 'metadataReady',
      importWarning: null,
    })

    revalidateDictationCatalog()

    return NextResponse.json(
      {
        alreadyExists: false,
        video: toDictationVideoRecord(video.toObject()),
        warning: null,
      },
      { status: 201 }
    )
  } catch (error) {
    if (error instanceof SyntaxError)
      return NextResponse.json({ message: t.invalidJson }, { status: 400 })

    const auth = authErrorResponse(error, messages)

    if (auth)
      return NextResponse.json(
        { message: auth.message },
        { status: auth.status }
      )

    const duplicate = duplicateKeyField(error)

    // Before scripts/migrateDictationAudio.ts runs, the old full unique index
    // on youtubeUrl refuses a second row with no YouTube URL. Any other
    // duplicate is the same file saved twice.
    if (duplicate)
      return NextResponse.json(
        {
          message:
            duplicate === 'youtubeUrl'
              ? t.audioIndexMigrationNeeded
              : t.audioAlreadySaved,
        },
        { status: 409 }
      )

    if (error instanceof MissingEnvironmentError)
      return NextResponse.json(
        { message: t.uploadNotConfigured },
        { status: 503 }
      )

    console.error('Failed to create dictation audio lesson', error)

    return NextResponse.json({ message: t.audioImportFailed }, { status: 500 })
  }
}

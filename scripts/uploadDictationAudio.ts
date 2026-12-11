import { readFile } from 'node:fs/promises'
import path from 'node:path'

import mongoose, { connect, disconnect, type Types } from 'mongoose'

import { getMongoDbUri } from '@/constants/environments'
import {
  createSignature,
  getCloudinaryConfig,
} from '@/lib/cloudinary/cloudinaryConfig'
import { getManualSchemaConnectOptions } from '@/lib/db/connectDatabase'
import { DictationSegmentModel } from '@/models/dictation/DictationSegmentModel'
import { DictationTranscriptModel } from '@/models/dictation/DictationTranscriptModel'
import { DictationVideoModel } from '@/models/dictation/DictationVideoModel'
import {
  createSection,
  createTopic,
} from '@/modules/dictation/content/adminContentRepository'
import { ieltsLessonLabel } from '@/modules/dictation/lessonLabel'
import { DICTATION_AUDIO_FOLDER } from '@/modules/dictation/schemas/audioImportPayloadSchema'
import { buildDictationSegments } from '@/modules/dictation/segmenting/buildSegments'
import { parseAudioImportRequest } from '@/modules/dictation/services/audioImportDecisions'
import {
  persistRebuiltSegments,
  toCueRecords,
} from '@/modules/dictation/services/rebuildTranscriptSegments'
import {
  getAudioTranscriptGate,
  parseTranscriptRequest,
} from '@/modules/dictation/services/transcriptRouteDecisions'
import { DEFAULT_DICTATION_LANGUAGE } from '@/modules/dictation/translations/languages'

import {
  type AudioPart,
  findAudioParts,
  IELTS_TOPIC_SLUG,
} from './lib/audioParts'
import { readSectionCatalog } from './lib/dictationCatalog'

/**
 * Upload the audio lessons in tools/audios to the dictation catalog: mp3 to
 * Cloudinary, one lesson per part, its SRT as the caption transcript, and the
 * lesson placed in its section of the IELTS Listening topic: "Cam N" for the
 * Cambridge books, the folder's name for the Recent Actual Test folders.
 *
 * Writes to the database in MONGODB_URI (the same one the app uses), and uploads
 * to the Cloudinary account in CLOUDINARY_URL. DRY-RUN by default: prints the
 * plan and writes nothing. Pass --apply to do it.
 *
 *   bun run dictation:upload-audio -- cam21            # dry run
 *   bun run dictation:upload-audio -- cam21 --apply    # upload for real
 *   bun run dictation:upload-audio -- recent --apply   # the Recent Actual Test folders
 *   bun run dictation:upload-audio -- --topic numbers  # a whole other topic
 *   bun run dictation:upload-audio -- --topic toefl-listening section-1
 *
 * Other topics read tools/audios/<topic slug>/ (lessons directly in it go to a
 * "Main" section, a "section N" folder goes to the section "Section N") and
 * the sections must already exist in the admin, or they are created.
 *
 * Safe to re-run: a lesson with the same title in the same section is left
 * alone (or only gets its captions when they are missing), and the Cloudinary
 * public id is the part id, so an uploaded file is never uploaded twice.
 */
mongoose.set('autoIndex', false)
mongoose.set('autoCreate', false)

const AUDIOS_ROOT = path.resolve('tools/audios')
const DEFAULT_TOPIC_SLUG = IELTS_TOPIC_SLUG
const UPLOAD_ATTEMPTS = 3

interface Options {
  filters: string[]
  apply: boolean
  replaceCaptions: boolean
  topicSlug: string
}

const USAGE = `Usage: bun run dictation:upload-audio -- [cam21 | cam21-test-1 | cam21-test-1-part-2 | recent ...] [options]

  --apply        upload and write (default is a dry run that writes nothing)
  --replace-captions  also swap the captions of lessons already uploaded for the
                 current .srt (the audio is not uploaded again)
  --topic <slug> topic the Cam sections live in (default ${DEFAULT_TOPIC_SLUG})
  --help         this text`

type Action = 'create' | 'resume' | 'recaption' | 'skip' | 'blocked'

interface PlannedPart {
  part: AudioPart
  action: Action
  note: string
}

function fail(message: string): never {
  console.error(message)
  process.exit(1)
}

function parseArgs(argv: string[]): Options {
  const options: Options = {
    filters: [],
    apply: false,
    replaceCaptions: false,
    topicSlug: DEFAULT_TOPIC_SLUG,
  }

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i] ?? ''

    if (arg === '--help' || arg === '-h') {
      console.info(USAGE)
      process.exit(0)
    } else if (arg === '--apply') options.apply = true
    else if (arg === '--replace-captions') options.replaceCaptions = true
    else if (arg === '--topic')
      options.topicSlug = argv[(i += 1)] || fail('--topic needs a slug')
    else if (arg.startsWith('-')) fail(`Unknown option ${arg}\n\n${USAGE}`)
    else options.filters.push(arg.toLowerCase())
  }

  return options
}

// MARK: Cloudinary

interface UploadedFile {
  audioUrl: string
  audioPublicId: string
  durationSeconds: number
}

async function uploadMp3(part: AudioPart): Promise<UploadedFile> {
  const config = getCloudinaryConfig()
  const bytes = await readFile(part.mp3Path)

  for (let attempt = 1; ; attempt += 1)
    try {
      // overwrite=false: if this part id is already on Cloudinary, its
      // details come back and nothing is uploaded again.
      const signed: Record<string, string> = {
        folder: DICTATION_AUDIO_FOLDER,
        overwrite: 'false',
        public_id: part.id,
        timestamp: Math.floor(Date.now() / 1000).toString(),
      }
      const form = new FormData()

      form.set(
        'file',
        new Blob([new Uint8Array(bytes)], { type: 'audio/mpeg' }),
        `${part.id}.mp3`
      )
      for (const [key, value] of Object.entries(signed)) form.set(key, value)
      form.set('api_key', config.apiKey)
      form.set('signature', createSignature(signed, config.apiSecret))

      const response = await fetch(
        `https://api.cloudinary.com/v1_1/${config.cloudName}/video/upload`,
        { method: 'POST', body: form, signal: AbortSignal.timeout(120_000) }
      )
      const payload = (await response.json().catch(() => ({}))) as {
        duration?: number
        error?: { message?: string }
        public_id?: string
        secure_url?: string
      }

      if (!response.ok || !payload.public_id || !payload.secure_url)
        throw new Error(
          payload.error?.message ?? `Cloudinary answered ${response.status}`
        )

      return {
        audioUrl: payload.secure_url,
        audioPublicId: payload.public_id,
        durationSeconds: Number(payload.duration ?? 0),
      }
    } catch (error) {
      if (attempt >= UPLOAD_ATTEMPTS) throw error

      console.info(`  upload attempt ${attempt} failed, retrying ...`)
      await new Promise(resolve => setTimeout(resolve, 2000 * attempt))
    }
}

// MARK: Transcript (the same steps as POST /api/dictation/transcripts)

type VideoDoc = NonNullable<
  Awaited<ReturnType<typeof DictationVideoModel.findOne>>
>

async function attachTranscript(video: VideoDoc, rawText: string) {
  const parsed = parseTranscriptRequest({
    videoId: String(video._id),
    language: 'en',
    role: 'primary',
    sourceType: 'captionFile',
    rawText,
  })

  if (!parsed.ok) throw new Error(parsed.body.message)

  if (
    getAudioTranscriptGate({
      qualityFlags: parsed.data.normalized.qualityFlags,
      role: 'primary',
      video,
    })
  )
    throw new Error('The SRT has no timings.')

  const normalized = parsed.data.normalized
  // The source hash only covers the words, so an SRT with the same words but
  // new timings would collide with the saved transcript: update that one.
  const sameWords = await DictationTranscriptModel.findOne({
    videoId: video._id,
    language: normalized.language,
    sourceHash: normalized.sourceHash,
  })

  await DictationTranscriptModel.updateMany(
    { videoId: video._id, isActive: true, _id: { $ne: sameWords?._id } },
    { $set: { isActive: false } }
  )

  const transcript =
    sameWords ??
    (await DictationTranscriptModel.create({
      videoId: video._id,
      sourceType: normalized.sourceType,
      language: normalized.language,
      isActive: true,
      rawText: parsed.data.rawText,
      rawCues: normalized.rawCues,
      sourceHash: normalized.sourceHash,
      qualityStatus: normalized.qualityStatus,
      qualityFlags: normalized.qualityFlags,
      cueCount: normalized.cueCount,
      segmentCount: 0,
      createdBy: 'manual',
    }))

  if (sameWords) {
    // set(): a plain cue array is not assignable to the Mongoose DocumentArray
    // type, but set() casts it the way create() does.
    sameWords.set({
      isActive: true,
      rawText: parsed.data.rawText,
      rawCues: normalized.rawCues,
      qualityStatus: normalized.qualityStatus,
      qualityFlags: normalized.qualityFlags,
      cueCount: normalized.cueCount,
    })
    await sameWords.save()
  }

  video.activeTranscriptId = transcript._id
  video.transcriptStatus = 'manualAdded'
  video.status = 'transcriptReady'
  await video.save()

  const stale = await DictationTranscriptModel.find({
    videoId: video._id,
    language: parsed.data.normalized.language,
    _id: { $ne: transcript._id },
  })
    .select('_id')
    .lean()

  if (stale.length > 0) {
    const ids = stale.map(item => item._id)

    await DictationSegmentModel.deleteMany({ transcriptId: { $in: ids } })
    await DictationTranscriptModel.deleteMany({ _id: { $in: ids } })
  }

  const built = buildDictationSegments({
    rawCues: toCueRecords(transcript.rawCues),
    rawText: transcript.rawText,
  })

  if (built.segments.length === 0)
    throw new Error('The captions produced no practice sentences.')

  await persistRebuiltSegments({ transcript, video, built })

  return built.segments.length
}

// MARK: Plan

async function planPart(
  part: AudioPart,
  sectionId: string | undefined,
  replaceCaptions: boolean
): Promise<PlannedPart> {
  // The id becomes the Cloudinary public id: anything that would need URL
  // escaping is rejected after the upload, so refuse it before uploading.
  if (!/^[A-Za-z0-9._-]+$/.test(part.id))
    return { part, action: 'blocked', note: 'id is not URL-safe' }
  if (!part.name) return { part, action: 'blocked', note: 'no <id>.name.txt' }
  if (!part.hasSrt) return { part, action: 'blocked', note: 'no .srt yet' }
  if (!sectionId) return { part, action: 'create', note: 'new section' }

  const existing = await DictationVideoModel.findOne({
    title: part.name,
    sectionId,
    status: { $ne: 'archived' },
  })
    .select('_id activeTranscriptId')
    .lean()

  if (!existing) return { part, action: 'create', note: '' }
  if (existing.activeTranscriptId)
    return replaceCaptions
      ? { part, action: 'recaption', note: 'captions will be replaced' }
      : { part, action: 'skip', note: 'already uploaded with captions' }

  return { part, action: 'resume', note: 'lesson exists, captions missing' }
}

// MARK: Apply

async function applyPart(
  planned: PlannedPart,
  topicId: string,
  sectionId: string
) {
  const { part } = planned
  const rawText = await readFile(part.srtPath, 'utf8')
  let video: VideoDoc | null = null

  if (planned.action === 'resume' || planned.action === 'recaption')
    video = await DictationVideoModel.findOne({
      title: part.name,
      sectionId,
      status: { $ne: 'archived' },
    })

  if (!video) {
    const uploaded = await uploadMp3(part)
    const parsed = parseAudioImportRequest(
      { title: part.name, ...uploaded },
      { cloudName: getCloudinaryConfig().cloudName }
    )

    if (!parsed.ok) throw new Error(`Cloudinary file rejected (${parsed.code})`)

    video = await DictationVideoModel.create({
      sourceType: 'audio',
      title: parsed.data.title,
      label: ieltsLessonLabel(part.sectionTitle, part.order),
      youtubeUrl: null,
      youtubeVideoId: null,
      audioUrl: parsed.data.audioUrl,
      audioPublicId: parsed.data.audioPublicId,
      durationSeconds: parsed.data.durationSeconds,
      level: null,
      defaultLanguage: DEFAULT_DICTATION_LANGUAGE,
      status: 'needsTranscript',
      transcriptStatus: 'manualNeeded',
      importStatus: 'metadataReady',
      importWarning: null,
      topicId: topicId as unknown as Types.ObjectId,
      sectionId: sectionId as unknown as Types.ObjectId,
      order: part.order,
    })
  }

  return attachTranscript(video, rawText)
}

async function main() {
  const options = parseArgs(process.argv.slice(2))
  const parts = await findAudioParts(
    AUDIOS_ROOT,
    options.filters,
    options.topicSlug
  )

  if (parts.length === 0) fail('No audio parts matched.')

  await connect(getMongoDbUri(), getManualSchemaConnectOptions())

  try {
    const { host, name } = mongoose.connection

    console.info(
      `${options.apply ? 'APPLY' : 'DRY RUN'}: ${parts.length} part(s) -> database "${name}" on ${host}`
    )

    const catalog = await readSectionCatalog(options.topicSlug)
    const planned: PlannedPart[] = []

    for (const part of parts)
      planned.push(
        await planPart(
          part,
          catalog.sectionByKey.get(part.sectionKey),
          options.replaceCaptions
        )
      )

    console.info(
      `topic "${options.topicSlug}": ${catalog.topicId ? 'found' : 'MISSING (will be created)'}`
    )

    const sectionsNeeded = new Map(
      parts.map(part => [part.sectionKey, part.sectionTitle])
    )
    const missingSections = [...sectionsNeeded].filter(
      ([key]) => !catalog.sectionByKey.has(key)
    )

    console.info(
      `sections: ${sectionsNeeded.size - missingSections.length} found, ${missingSections.length} missing${missingSections.length ? ` (will be created: ${missingSections.map(([, title]) => title).join(', ')})` : ''}`
    )

    for (const item of planned)
      console.info(
        `  ${item.action.padEnd(7)} ${item.part.id.padEnd(22)} ${item.part.name ?? '-'}${item.note ? `  [${item.note}]` : ''}`
      )

    const counts = planned.reduce<Record<string, number>>((acc, item) => {
      acc[item.action] = (acc[item.action] ?? 0) + 1

      return acc
    }, {})

    console.info(`plan: ${JSON.stringify(counts)}`)

    if (!options.apply) {
      console.info('Nothing written. Add --apply to upload.')

      return
    }

    // Topic and sections that are missing are created here, so a cam without
    // a section yet still lands somewhere sensible.
    const topicId =
      catalog.topicId ??
      (await createTopic({
        title: options.topicSlug
          .split('-')
          .map(word => word.charAt(0).toUpperCase() + word.slice(1))
          .join(' '),
        hasVideoMedia: false,
      }))

    for (const [key, title] of missingSections) {
      catalog.sectionByKey.set(key, await createSection(topicId, title))
      console.info(`created section "${title}"`)
    }

    let done = 0
    let failed = 0

    for (const item of planned) {
      if (item.action === 'skip' || item.action === 'blocked') continue

      const sectionId = catalog.sectionByKey.get(item.part.sectionKey)

      if (!sectionId) continue

      try {
        const sentences = await applyPart(item, topicId, sectionId)

        done += 1
        console.info(
          `ok      ${item.part.id} "${item.part.name}" (${sentences} sentences)`
        )
      } catch (error) {
        failed += 1
        console.info(
          `FAILED  ${item.part.id}: ${error instanceof Error ? error.message : String(error)}`
        )
      }
    }

    console.info(
      `\ndone: ${done} uploaded, ${failed} failed, ${counts.skip ?? 0} already there, ${counts.blocked ?? 0} blocked`
    )
    console.info(
      'The site caches its lists: run `bun run content:revalidate` so they show up.'
    )
    if (failed > 0) process.exitCode = 1
  } finally {
    await disconnect()
  }
}

main().catch(error => {
  console.error(error)
  process.exit(1)
})

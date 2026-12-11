import { readFile, stat } from 'node:fs/promises'
import path from 'node:path'

import mongoose, { connect, disconnect } from 'mongoose'

import { getMongoDbUri } from '@/constants/environments'
import { getManualSchemaConnectOptions } from '@/lib/db/connectDatabase'
import { DictationTranscriptModel } from '@/models/dictation/DictationTranscriptModel'
import { DictationVideoModel } from '@/models/dictation/DictationVideoModel'
import { parseTranscriptRequest } from '@/modules/dictation/services/transcriptRouteDecisions'

import { findAudioParts } from './lib/audioParts'
import { readSectionCatalog } from './lib/dictationCatalog'

/**
 * Attach the Vietnamese caption track (<id>.vi.srt, the same timings as the
 * English SRT) to each uploaded audio lesson. It is the same record the admin's
 * "add translation" step creates (role "translation", language "vi"): the
 * practice page matches it to the English sentences by time.
 *
 * Writes to the database in MONGODB_URI. DRY-RUN by default: prints the plan
 * and writes nothing. Pass --apply to do it. Re-running is safe: a track that
 * is already saved is left alone, and a .vi.srt with changed words or timings
 * replaces the old track.
 *
 *   bun run dictation:upload-translations -- cam21            # dry run
 *   bun run dictation:upload-translations -- cam21 --apply    # upload
 */
mongoose.set('autoIndex', false)
mongoose.set('autoCreate', false)

const AUDIOS_ROOT = path.resolve('tools/audios')
const DEFAULT_TOPIC_SLUG = 'ielts-listening'
const LANGUAGE = 'vi'

const USAGE = `Usage: bun run dictation:upload-translations -- [cam21 | cam21-test-1 | recent ...] [options]

  --apply        write the tracks (default is a dry run that writes nothing)
  --topic <slug> topic the sections live in (default ${DEFAULT_TOPIC_SLUG})
  --help         this text`

type Action = 'add' | 'same' | 'replace' | 'no-lesson' | 'no-vi'

function fail(message: string): never {
  console.error(message)
  process.exit(1)
}

async function exists(file: string) {
  try {
    await stat(file)

    return true
  } catch {
    return false
  }
}

async function main() {
  const filters: string[] = []
  let apply = false
  let topicSlug = DEFAULT_TOPIC_SLUG
  const args = process.argv.slice(2)

  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i] ?? ''

    if (arg === '--help' || arg === '-h') {
      console.info(USAGE)
      process.exit(0)
    } else if (arg === '--apply') apply = true
    else if (arg === '--topic')
      topicSlug = args[(i += 1)] || fail('--topic needs a slug')
    else if (arg.startsWith('-')) fail(`Unknown option ${arg}\n\n${USAGE}`)
    else filters.push(arg.toLowerCase())
  }

  const parts = await findAudioParts(AUDIOS_ROOT, filters, topicSlug)

  if (parts.length === 0) fail('No audio parts matched.')

  await connect(getMongoDbUri(), getManualSchemaConnectOptions())

  try {
    const { host, name } = mongoose.connection

    console.info(
      `${apply ? 'APPLY' : 'DRY RUN'}: ${parts.length} part(s) -> database "${name}" on ${host}`
    )

    const catalog = await readSectionCatalog(topicSlug)

    if (!catalog.topicId) fail(`Topic "${topicSlug}" not found.`)

    const counts: Record<Action, number> = {
      add: 0,
      same: 0,
      replace: 0,
      'no-lesson': 0,
      'no-vi': 0,
    }
    let failed = 0

    for (const part of parts) {
      const viPath = part.srtPath.replace(/\.srt$/, '.vi.srt')
      const sectionId = catalog.sectionByKey.get(part.sectionKey)

      if (!(await exists(viPath))) {
        counts['no-vi'] += 1
        continue
      }

      const video =
        sectionId && part.name
          ? await DictationVideoModel.findOne({
              title: part.name,
              sectionId,
              status: { $ne: 'archived' },
            })
              .select('_id')
              .lean()
          : null

      if (!video) {
        counts['no-lesson'] += 1
        console.info(`  no lesson ${part.id} (upload the lesson first)`)
        continue
      }

      const parsed = parseTranscriptRequest({
        videoId: String(video._id),
        language: LANGUAGE,
        role: 'translation',
        sourceType: 'captionFile',
        rawText: await readFile(viPath, 'utf8'),
      })

      if (!parsed.ok) {
        failed += 1
        console.info(`  FAILED  ${part.id}: ${parsed.body.message}`)
        continue
      }

      const { normalized, rawText } = parsed.data
      const existing = await DictationTranscriptModel.find({
        videoId: video._id,
        language: normalized.language,
        isActive: false,
      })
        .select('sourceHash rawText')
        .lean()
      // The source hash only covers the words: also compare the raw text, so a
      // .vi.srt with the same words but new timings replaces the saved track.
      const action: Action = existing.some(
        track =>
          track.sourceHash === normalized.sourceHash &&
          track.rawText === rawText
      )
        ? 'same'
        : existing.length > 0
          ? 'replace'
          : 'add'

      counts[action] += 1

      if (!apply || action === 'same') continue

      try {
        // One track per language: a changed file replaces the old one.
        await DictationTranscriptModel.deleteMany({
          videoId: video._id,
          language: normalized.language,
          isActive: false,
        })
        await DictationTranscriptModel.create({
          videoId: video._id,
          sourceType: normalized.sourceType,
          language: normalized.language,
          isActive: false,
          rawText,
          rawCues: normalized.rawCues,
          sourceHash: normalized.sourceHash,
          qualityStatus: normalized.qualityStatus,
          qualityFlags: normalized.qualityFlags,
          cueCount: normalized.cueCount,
          segmentCount: 0,
          createdBy: 'manual',
        })
        console.info(`ok      ${part.id} "${part.name}" (${action})`)
      } catch (error) {
        failed += 1
        console.info(
          `  FAILED  ${part.id}: ${error instanceof Error ? error.message : String(error)}`
        )
      }
    }

    console.info(
      `plan: ${JSON.stringify(counts)}${failed ? `, failed ${failed}` : ''}`
    )

    if (!apply) console.info('Nothing written. Add --apply to upload.')
    else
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

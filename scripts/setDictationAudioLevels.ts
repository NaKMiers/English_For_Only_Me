import { readFile } from 'node:fs/promises'
import path from 'node:path'

import mongoose, { connect, disconnect } from 'mongoose'

import { getMongoDbUri } from '@/constants/environments'
import { getManualSchemaConnectOptions } from '@/lib/db/connectDatabase'
import { DictationVideoModel } from '@/models/dictation/DictationVideoModel'
import {
  type DictationLevel,
  isDictationLevel,
} from '@/modules/dictation/levels'

import {
  findAudioParts,
  IELTS_TOPIC_SLUG,
  topicFolderName,
} from './lib/audioParts'
import { readSectionCatalog } from './lib/dictationCatalog'

/**
 * Set the CEFR level of the uploaded audio lessons from the level the source
 * site shows for each lesson (tools/audios/titles.json). It only fills a
 * lesson that has NO level yet: a level an admin picked is never overwritten.
 *
 * Writes to the database in MONGODB_URI. DRY-RUN by default: prints the plan
 * and writes nothing. Pass --apply to do it.
 *
 *   bun run dictation:set-levels -- cam21            # dry run
 *   bun run dictation:set-levels -- cam21 --apply    # set the levels
 *   bun run dictation:set-levels -- --apply          # every part
 */
mongoose.set('autoIndex', false)
mongoose.set('autoCreate', false)

const AUDIOS_ROOT = path.resolve('tools/audios')
const DEFAULT_TOPIC_SLUG = IELTS_TOPIC_SLUG

const USAGE = `Usage: bun run dictation:set-levels -- [cam21 | cam21-test-1 | recent ...] [options]

  --apply        write the levels (default is a dry run that writes nothing)
  --topic <slug> topic the sections live in (default ${DEFAULT_TOPIC_SLUG})
  --help         this text`

function fail(message: string): never {
  console.error(message)
  process.exit(1)
}

async function readLevels(
  topicSlug: string
): Promise<Map<string, DictationLevel>> {
  const folder =
    topicSlug === IELTS_TOPIC_SLUG
      ? AUDIOS_ROOT
      : path.join(AUDIOS_ROOT, topicFolderName(topicSlug))
  const index = JSON.parse(
    await readFile(path.join(folder, 'titles.json'), 'utf8')
  ) as Record<string, { level?: string }>
  const levels = new Map<string, DictationLevel>()

  for (const [id, entry] of Object.entries(index))
    if (isDictationLevel(entry.level)) levels.set(id, entry.level)

  return levels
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
  const levels = await readLevels(topicSlug)

  if (parts.length === 0) fail('No audio parts matched.')

  await connect(getMongoDbUri(), getManualSchemaConnectOptions())

  try {
    const { host, name } = mongoose.connection

    console.info(
      `${apply ? 'APPLY' : 'DRY RUN'}: ${parts.length} part(s) -> database "${name}" on ${host}`
    )

    const catalog = await readSectionCatalog(topicSlug)

    if (!catalog.topicId) fail(`Topic "${topicSlug}" not found.`)

    const sectionByKey = catalog.sectionByKey

    const videos = await DictationVideoModel.find({
      sectionId: { $in: [...sectionByKey.values()] },
      status: { $ne: 'archived' },
    })
      .select('_id title sectionId level')
      .lean()
    const videoByTitle = new Map(
      videos.map(video => [`${video.sectionId}|${video.title}`, video])
    )

    const updates: { id: unknown; level: DictationLevel }[] = []
    const counts = { set: 0, same: 0, kept: 0, noLesson: 0, noLevel: 0 }

    for (const part of parts) {
      const level = levels.get(part.fileId)
      const sectionId = sectionByKey.get(part.sectionKey)
      const video =
        sectionId && part.name
          ? videoByTitle.get(`${sectionId}|${part.name}`)
          : undefined

      if (!video) counts.noLesson += 1
      else if (!level) counts.noLevel += 1
      else if (video.level === level) counts.same += 1
      else if (video.level) {
        counts.kept += 1
        console.info(
          `  keep    ${part.id}: has ${video.level}, source says ${level}`
        )
      } else {
        counts.set += 1
        updates.push({ id: video._id, level })
      }
    }

    const byLevel = updates.reduce<Record<string, number>>((acc, item) => {
      acc[item.level] = (acc[item.level] ?? 0) + 1

      return acc
    }, {})

    console.info(
      `plan: ${JSON.stringify(counts)}; to set: ${JSON.stringify(byLevel)}`
    )

    if (!apply) {
      console.info('Nothing written. Add --apply to set the levels.')

      return
    }

    if (updates.length === 0) return

    const result = await DictationVideoModel.bulkWrite(
      updates.map(item => ({
        updateOne: {
          // Only while it still has no level, so a concurrent edit wins.
          filter: { _id: item.id, level: null },
          update: { $set: { level: item.level } },
        },
      }))
    )

    console.info(`done: ${result.modifiedCount} lesson(s) got a level.`)
    console.info(
      'The site caches its lists: run `bun run content:revalidate` so they show up.'
    )
  } finally {
    await disconnect()
  }
}

main().catch(error => {
  console.error(error)
  process.exit(1)
})

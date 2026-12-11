import mongoose, { connect, disconnect } from 'mongoose'

import { getMongoDbUri } from '@/constants/environments'
import { getManualSchemaConnectOptions } from '@/lib/db/connectDatabase'
import { DictationSectionModel } from '@/models/dictation/DictationSectionModel'
import { DictationTopicModel } from '@/models/dictation/DictationTopicModel'
import { DictationVideoModel } from '@/models/dictation/DictationVideoModel'
import {
  camLabelFromPublicId,
  ieltsLessonLabel,
} from '@/modules/dictation/lessonLabel'

import { IELTS_TOPIC_SLUG } from './lib/audioParts'

/**
 * Give the IELTS Listening lessons the series label the source site shows
 * above their name ("Cam 21 - Test 1 - Part 1", "IELTS Recent Actual Test 29 -
 * Part 1"), worked out from each lesson's section and order. A Cam lesson
 * whose file name says another part is skipped and reported, never guessed.
 *
 * Writes to the database in MONGODB_URI. DRY-RUN by default: prints the plan
 * and writes nothing. Pass --apply to do it.
 *
 *   bun run dictation:set-labels            # dry run
 *   bun run dictation:set-labels -- --apply # write the labels
 */
mongoose.set('autoIndex', false)
mongoose.set('autoCreate', false)

const USAGE = `Usage: bun run dictation:set-labels -- [options]

  --apply        write the labels (default is a dry run that writes nothing)
  --topic <slug> topic to label (default ${IELTS_TOPIC_SLUG})
  --help         this text`

function fail(message: string): never {
  console.error(message)
  process.exit(1)
}

async function main() {
  let apply = false
  let topicSlug = IELTS_TOPIC_SLUG
  const args = process.argv.slice(2)

  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i] ?? ''

    if (arg === '--help' || arg === '-h') {
      console.info(USAGE)
      process.exit(0)
    } else if (arg === '--apply') apply = true
    else if (arg === '--topic')
      topicSlug = args[(i += 1)] || fail('--topic needs a slug')
    else fail(`Unknown option ${arg}\n\n${USAGE}`)
  }

  await connect(getMongoDbUri(), getManualSchemaConnectOptions())

  try {
    const { host, name } = mongoose.connection

    console.info(
      `${apply ? 'APPLY' : 'DRY RUN'}: topic "${topicSlug}" -> database "${name}" on ${host}`
    )

    const topic = await DictationTopicModel.findOne({ slug: topicSlug })
      .select('_id')
      .lean()

    if (!topic) fail(`Topic "${topicSlug}" not found.`)

    const sections = await DictationSectionModel.find({ topicId: topic._id })
      .select('_id title')
      .lean()
    const updates: { id: unknown; label: string }[] = []
    const counts = { set: 0, same: 0, noLabel: 0, mismatch: 0 }

    for (const section of sections) {
      const videos = await DictationVideoModel.find({
        sectionId: section._id,
        status: { $ne: 'archived' },
      })
        .select('_id title label order audioPublicId')
        .sort({ order: 1 })
        .lean()

      for (const video of videos) {
        const label = ieltsLessonLabel(section.title, video.order)
        const fromFile = camLabelFromPublicId(video.audioPublicId ?? null)

        if (!label) {
          counts.noLabel += 1
          continue
        }
        if (fromFile && fromFile !== label) {
          counts.mismatch += 1
          console.warn(
            `  skip "${video.title}" (${section.title}, order ${video.order}): order says ${label}, file says ${fromFile}`
          )
          continue
        }
        if (video.label === label) {
          counts.same += 1
          continue
        }

        counts.set += 1
        updates.push({ id: video._id, label })
        console.info(`  ${label.padEnd(38)} ${video.title}`)
      }
    }

    console.info(
      `${counts.set} to set, ${counts.same} already set, ${counts.noLabel} with no label, ${counts.mismatch} skipped (order and file disagree)`
    )

    if (!apply) {
      console.info('Dry run: nothing written. Pass --apply to write.')

      return
    }
    if (updates.length === 0) return

    const result = await DictationVideoModel.bulkWrite(
      updates.map(({ id, label }) => ({
        updateOne: { filter: { _id: id }, update: { $set: { label } } },
      }))
    )

    console.info(`Wrote ${result.modifiedCount} label(s).`)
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

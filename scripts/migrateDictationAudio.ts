import mongoose, { connect, disconnect } from 'mongoose'

import { getMongoDbUri } from '@/constants/environments'
import { getManualSchemaConnectOptions } from '@/lib/db/connectDatabase'

import {
  decideYoutubeUrlIndexAction,
  type ExistingIndex,
  YOUTUBE_URL_INDEX_NAME,
  YOUTUBE_URL_PARTIAL_FILTER,
} from './lib/dictationAudioIndex'

/**
 * One-time move for audio dictation lessons: the `youtubeUrl` unique index
 * becomes unique among string values only, so audio rows (no YouTube URL)
 * stop colliding, and `audioPublicId` gets its partial unique index (one
 * lesson per uploaded file). scripts/syncIndexes.ts never drops an index, and the new one
 * has the same name, so this drops the old one first and builds the new one.
 * Run it on each database (local, production) before the first audio import.
 * Idempotent: a migrated database is reported and left alone.
 *
 * DRY-RUN by default - prints the plan. Pass --apply to change the index.
 *
 *   bun run dictation:migrate-audio           # dry run, writes nothing
 *   bun run dictation:migrate-audio --apply   # drop + create the index
 */
mongoose.set('autoIndex', false)
mongoose.set('autoCreate', false)

const COLLECTION = 'dictationvideos'
const AUDIO_PUBLIC_ID_INDEX_NAME = 'audioPublicId_1'
const apply = process.argv.includes('--apply')

async function main() {
  await connect(getMongoDbUri(), getManualSchemaConnectOptions())

  const database = mongoose.connection.db

  if (!database) throw new Error('No database handle after connecting.')

  const exists = (
    await database.listCollections({ name: COLLECTION }).toArray()
  ).length

  if (!exists) {
    console.info(`${COLLECTION}: not present, nothing to migrate.`)
    return
  }

  const collection = database.collection(COLLECTION)
  const indexes = (await collection.indexes()) as ExistingIndex[]
  const action = decideYoutubeUrlIndexAction(indexes)

  const hasAudioIdIndex = indexes.some(
    index => index.name === AUDIO_PUBLIC_ID_INDEX_NAME
  )

  console.info(`${COLLECTION}.${YOUTUBE_URL_INDEX_NAME}: ${action}`)
  console.info(
    `${COLLECTION}.${AUDIO_PUBLIC_ID_INDEX_NAME}: ${hasAudioIdIndex ? 'skip' : 'create'}`
  )

  if (action === 'skip' && hasAudioIdIndex) return

  if (!apply) {
    console.info('\nDry run. Re-run with --apply to change the indexes.')
    return
  }

  if (!hasAudioIdIndex) {
    await collection.createIndex(
      { audioPublicId: 1 },
      {
        name: AUDIO_PUBLIC_ID_INDEX_NAME,
        partialFilterExpression: { audioPublicId: { $type: 'string' } },
        unique: true,
      }
    )
    console.info(`  -> created ${AUDIO_PUBLIC_ID_INDEX_NAME}`)
  }

  if (action === 'skip') return

  if (action === 'replace') {
    await collection.dropIndex(YOUTUBE_URL_INDEX_NAME)
    console.info('  -> dropped the old index')
  }

  await collection.createIndex(
    { youtubeUrl: 1 },
    {
      name: YOUTUBE_URL_INDEX_NAME,
      partialFilterExpression: YOUTUBE_URL_PARTIAL_FILTER,
      unique: true,
    }
  )
  console.info('  -> created the partial unique index')
}

main()
  .catch(error => {
    console.error(error)
    process.exitCode = 1
  })
  .finally(() => void disconnect())

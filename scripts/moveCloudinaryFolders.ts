import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'

import { BSON } from 'mongodb'
import mongoose, { connect, disconnect } from 'mongoose'

import { getMongoDbUri } from '@/constants/environments'
import { CACHE_TAGS } from '@/lib/db/cacheTags'
import {
  createSignature,
  getCloudinaryConfig,
} from '@/lib/cloudinary/cloudinaryConfig'
import { getManualSchemaConnectOptions } from '@/lib/db/connectDatabase'

import {
  collectStrings,
  FOLDER_MOVES,
  type FolderMove,
  type MovedAsset,
  type MoveResourceType,
  newPublicIdFor,
  rewriteStoredValue,
} from './lib/cloudinaryFolderMove'
import { requestContentRevalidation } from './lib/requestContentRevalidation'

/**
 * Move this app's old top-level Cloudinary folders (`dictation/`, `ielts/`)
 * under `english-for-only-me/`. The environment uses FIXED folders, so a move
 * is a rename of each file's public id, which changes its URL: every stored
 * URL and public id in MongoDB is rewritten right after its files move.
 *
 * Costs no credits: a rename is free, and the eager `f_mp3` URLs are pointed
 * at the original mp3 instead, so nothing has to be transformed again.
 * Idempotent: files already moved are looked up, not renamed again.
 *
 * DRY-RUN by default - prints the plan, writes nothing. With --apply it backs
 * up every document it will change to tmp/cloudinary-move/, renames, rewrites
 * each document as soon as its files moved, renames the files no document
 * uses, deletes the emptied old folders and expires the content cache.
 *
 *   bun run cloudinary:move-folders                          # dry run
 *   bun run cloudinary:move-folders --only=dictation --apply # one group
 *   bun run cloudinary:move-folders --apply                  # everything
 */
mongoose.set('autoIndex', false)
mongoose.set('autoCreate', false)

const COLLECTIONS = ['dictationvideos', 'ieltstests'] as const
const apply = process.argv.includes('--apply')
const only = process.argv.find(arg => arg.startsWith('--only='))?.slice(7)
const moves = FOLDER_MOVES.filter(move => !only || move.group === only)
const config = getCloudinaryConfig()
const adminAuth = `Basic ${Buffer.from(`${config.apiKey}:${config.apiSecret}`).toString('base64')}`
const outDir = path.join(process.cwd(), 'tmp', 'cloudinary-move')
const stamp = new Date().toISOString().replace(/[:.]/g, '-')
const renameLog = path.join(outDir, `renames-${stamp}.jsonl`)

interface ListedAsset {
  public_id: string
  version: number
  format: string
}

async function listAssets(resourceType: MoveResourceType, prefix: string) {
  const assets: ListedAsset[] = []
  let cursor: string | undefined

  do {
    const query = new URLSearchParams({ prefix, max_results: '500' })

    if (cursor) query.set('next_cursor', cursor)

    const response = await fetch(
      `https://api.cloudinary.com/v1_1/${config.cloudName}/resources/${resourceType}/upload?${query}`,
      { headers: { Authorization: adminAuth } }
    )
    const payload = (await response.json()) as {
      resources?: ListedAsset[]
      next_cursor?: string
      error?: { message?: string }
    }

    if (!response.ok)
      throw new Error(
        `list ${prefix} failed: ${payload.error?.message ?? response.status}`
      )

    assets.push(...(payload.resources ?? []))
    cursor = payload.next_cursor
  } while (cursor)

  return assets
}

async function renameAsset(oldPublicId: string, move: FolderMove) {
  const signed = {
    from_public_id: oldPublicId,
    timestamp: Math.floor(Date.now() / 1000).toString(),
    to_public_id: newPublicIdFor(oldPublicId, move),
  }
  const form = new FormData()

  for (const [key, value] of Object.entries(signed)) form.set(key, value)

  form.set('api_key', config.apiKey)
  form.set('signature', createSignature(signed, config.apiSecret))

  const response = await fetch(
    `https://api.cloudinary.com/v1_1/${config.cloudName}/${move.resourceType}/rename`,
    { method: 'POST', body: form }
  )
  const payload = (await response.json()) as Partial<ListedAsset> & {
    error?: { message?: string }
  }

  if (!response.ok || !payload.public_id || !payload.version || !payload.format)
    throw new Error(
      `rename ${oldPublicId} failed: ${payload.error?.message ?? response.status}`
    )

  appendFileSync(
    renameLog,
    `${JSON.stringify({ resourceType: move.resourceType, from: oldPublicId, to: payload.public_id })}\n`
  )

  return {
    publicId: payload.public_id,
    resourceType: move.resourceType,
    version: payload.version,
    format: payload.format,
  } satisfies MovedAsset
}

async function deleteFolderIfEmpty(folder: string) {
  const response = await fetch(
    `https://api.cloudinary.com/v1_1/${config.cloudName}/folders/${folder}`,
    { method: 'DELETE', headers: { Authorization: adminAuth } }
  )
  const payload = (await response.json().catch(() => ({}))) as {
    error?: { message?: string }
  }

  console.info(
    response.ok
      ? `folder ${folder}: deleted`
      : `folder ${folder}: kept (${payload.error?.message ?? response.status})`
  )
}

async function main() {
  console.info(`${apply ? 'APPLY' : 'DRY RUN'}${only ? ` (only ${only})` : ''}`)

  /** Assets still at an old id, and assets already at their new id. */
  const pending = new Map<string, FolderMove>()
  const moved = new Map<string, MovedAsset>()

  for (const move of moves) {
    for (const asset of await listAssets(move.resourceType, move.from))
      pending.set(asset.public_id, move)
    for (const asset of await listAssets(move.resourceType, move.to))
      moved.set(asset.public_id, {
        publicId: asset.public_id,
        resourceType: move.resourceType,
        version: asset.version,
        format: asset.format,
      })
    console.info(`${move.resourceType} ${move.from} -> ${move.to}`)
  }

  console.info(`files to rename: ${pending.size}, already moved: ${moved.size}`)

  await connect(getMongoDbUri(), getManualSchemaConnectOptions())

  const database = mongoose.connection.db

  if (!database) throw new Error('No database handle after connecting.')

  mkdirSync(outDir, { recursive: true })

  const lookup = (id: string) => moved.get(id)
  const renameAndCount = async (oldPublicId: string, move: FolderMove) => {
    const asset = await renameAsset(oldPublicId, move)

    filesRenamed++

    return asset
  }
  const referenced = new Set<string>()
  const problems: string[] = []
  let fieldsChanged = 0
  let docsChanged = 0
  let filesRenamed = 0
  let transformsDropped = 0

  for (const name of COLLECTIONS) {
    const collection = database.collection(name)
    const docs = await collection.find().toArray()
    const touched = docs.filter(doc =>
      collectStrings(doc).some(
        field =>
          rewriteStoredValue(field.value, config.cloudName, lookup, moves)
            .kind !== 'none'
      )
    )

    if (apply && touched.length)
      writeFileSync(
        path.join(outDir, `backup-${name}-${stamp}.json`),
        BSON.EJSON.stringify(touched, undefined, 1, { relaxed: false })
      )

    for (const doc of touched) {
      // 1. Rename the files this document uses (dry run: pretend).
      for (const field of collectStrings(doc)) {
        const result = rewriteStoredValue(
          field.value,
          config.cloudName,
          lookup,
          moves
        )

        if (result.kind !== 'needsRename') continue

        referenced.add(result.oldPublicId)

        const newId = newPublicIdFor(result.oldPublicId, result.move)

        if (moved.has(newId)) continue
        if (!pending.has(result.oldPublicId)) {
          problems.push(
            `${name} ${doc._id} ${field.path}: missing file ${result.oldPublicId}`
          )
          continue
        }

        moved.set(
          newId,
          apply
            ? await renameAndCount(result.oldPublicId, result.move)
            : {
                publicId: newId,
                resourceType: result.move.resourceType,
                version: 0,
                format: field.value.match(/\.(\w+)$/)?.[1] ?? 'mp3',
              }
        )
        pending.delete(result.oldPublicId)
      }

      // 2. Rewrite every stored value now that its file is at the new id.
      const set: Record<string, string> = {}

      for (const field of collectStrings(doc)) {
        const result = rewriteStoredValue(
          field.value,
          config.cloudName,
          lookup,
          moves
        )

        if (result.kind === 'rewrite') {
          set[field.path] = result.value
          referenced.add(result.oldPublicId)
          if (result.dropped) transformsDropped++
        } else if (result.kind === 'unsupported')
          problems.push(`${name} ${doc._id} ${field.path}: ${result.reason}`)
      }

      const count = Object.keys(set).length

      if (!count) continue

      fieldsChanged += count
      docsChanged++

      if (apply) await collection.updateOne({ _id: doc._id }, { $set: set })
    }

    console.info(
      `${name}: ${touched.length} document(s) reference moved folders`
    )
  }

  // 3. Files no document uses still move, so the old folders end up empty.
  const orphans = [...pending.entries()].filter(([id]) => !referenced.has(id))

  console.info(`files no document uses: ${orphans.length}`)

  if (apply) for (const [id, move] of orphans) await renameAndCount(id, move)

  console.info(
    `documents changed: ${docsChanged}, fields: ${fieldsChanged}, f_mp3 URLs pointed at the original: ${transformsDropped}`
  )

  if (problems.length) {
    console.warn(`left unchanged (${problems.length}):`)
    for (const problem of problems) console.warn(`  ${problem}`)
  }

  if (!apply) {
    console.info(
      'Dry run: nothing was renamed or written. Re-run with --apply.'
    )
    return
  }

  // A re-run on a finished move: no backup, no folder calls, no cache ping.
  if (!filesRenamed && !docsChanged) {
    console.info('Nothing to move: every file and stored URL is already done.')
    return
  }

  console.info(
    `backups and rename log: ${path.relative(process.cwd(), outDir)}`
  )

  const folders = [...new Set(moves.map(move => move.from.replace(/\/$/, '')))]
  const parents = [
    ...new Set(folders.map(folder => folder.split('/')[0] ?? '')),
  ]

  for (const folder of [...folders, ...parents])
    await deleteFolderIfEmpty(folder)

  await requestContentRevalidation(
    only === 'dictation'
      ? [CACHE_TAGS.dictationCatalog]
      : only === 'ielts'
        ? [CACHE_TAGS.ieltsContent]
        : [CACHE_TAGS.dictationCatalog, CACHE_TAGS.ieltsContent]
  )
}

main()
  .catch(error => {
    console.error('Failed to move Cloudinary folders', error)
    process.exitCode = 1
  })
  .finally(() => disconnect())

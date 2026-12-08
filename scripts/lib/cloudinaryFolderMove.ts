import { CLOUDINARY_FOLDERS } from '@/lib/cloudinary/folders'

export type MoveResourceType = 'image' | 'video'

export interface FolderMove {
  /** Short name for `--only=<group>`. */
  group: 'dictation' | 'ielts'
  resourceType: MoveResourceType
  /** Old public id prefix, with a trailing slash. */
  from: string
  /** New public id prefix, with a trailing slash. */
  to: string
}

/** The top-level folders that moved under the app's root folder. */
export const FOLDER_MOVES: readonly FolderMove[] = [
  {
    group: 'dictation',
    resourceType: 'video',
    from: 'dictation/audio/',
    to: `${CLOUDINARY_FOLDERS.dictationAudio}/`,
  },
  {
    group: 'ielts',
    resourceType: 'video',
    from: 'ielts/audio/',
    to: `${CLOUDINARY_FOLDERS.ieltsAudio}/`,
  },
  {
    group: 'ielts',
    resourceType: 'image',
    from: 'ielts/images/',
    to: `${CLOUDINARY_FOLDERS.ieltsImages}/`,
  },
]

/** An asset as it stands at its NEW public id. */
export interface MovedAsset {
  publicId: string
  resourceType: MoveResourceType
  version: number
  format: string
}

export function findMove(publicId: string, moves = FOLDER_MOVES) {
  return moves.find(move => publicId.startsWith(move.from)) ?? null
}

export function newPublicIdFor(publicId: string, move: FolderMove) {
  return `${move.to}${publicId.slice(move.from.length)}`
}

/**
 * The plain delivery URL of the ORIGINAL file: no transformation, so serving
 * it never spends transformation credits.
 */
export function deliveryUrl(cloudName: string, asset: MovedAsset) {
  return `https://res.cloudinary.com/${cloudName}/${asset.resourceType}/upload/v${asset.version}/${asset.publicId}.${asset.format}`
}

function escapeRegex(input: string) {
  return input.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

export type RewriteResult =
  | { kind: 'none' }
  | { kind: 'rewrite'; value: string; oldPublicId: string; dropped?: string }
  | { kind: 'needsRename'; oldPublicId: string; move: FolderMove }
  | { kind: 'unsupported'; reason: string }

/**
 * Decide the new value of one stored string: a bare public id or a delivery
 * URL on our cloud that points into a moved folder. `lookup` returns the
 * asset at its NEW public id, or undefined while it has not been renamed.
 *
 * A URL may only carry `f_<format>` (the old eager mp3) and only when the
 * original already has that format: the new URL serves the original, so a
 * derived file never has to be generated again. Anything else is reported,
 * never rewritten to something that would cost credits.
 */
export function rewriteStoredValue(
  value: string,
  cloudName: string,
  lookup: (newPublicId: string) => MovedAsset | undefined,
  moves = FOLDER_MOVES
): RewriteResult {
  const urlPattern = new RegExp(
    `^https://res\\.cloudinary\\.com/${escapeRegex(cloudName)}/(image|video)/upload/(.*)$`
  )
  const urlMatch = value.match(urlPattern)
  let publicId = value
  let urlParts: {
    resourceType: string
    transform: string
    extension: string
  } | null = null

  if (urlMatch) {
    const rest = urlMatch[2] ?? ''

    if (moves.some(candidate => rest.includes(candidate.to)))
      return { kind: 'none' }

    const move = moves.find(candidate => rest.includes(candidate.from))

    if (!move) return { kind: 'none' }

    const start = rest.indexOf(move.from)
    const prefix = rest.slice(0, start).replace(/v\d+\/$/, '')
    const file = rest.slice(start)
    const dot = file.lastIndexOf('.')

    if (dot < 0)
      return { kind: 'unsupported', reason: `no extension: ${value}` }

    publicId = file.slice(0, dot)
    urlParts = {
      resourceType: urlMatch[1] ?? '',
      transform: prefix.replace(/\/$/, ''),
      extension: file.slice(dot + 1),
    }
  } else if (value.includes('res.cloudinary.com')) return { kind: 'none' }
  else if (moves.some(candidate => value.startsWith(candidate.to)))
    return { kind: 'none' }

  const move = findMove(publicId, moves)

  if (!move) return { kind: 'none' }
  if (!urlParts && /[\s?#]/.test(publicId)) return { kind: 'none' }
  if (urlParts && urlParts.resourceType !== move.resourceType)
    return { kind: 'unsupported', reason: `resource type: ${value}` }

  const asset = lookup(newPublicIdFor(publicId, move))

  if (!asset) return { kind: 'needsRename', oldPublicId: publicId, move }
  if (!urlParts)
    return { kind: 'rewrite', value: asset.publicId, oldPublicId: publicId }

  const { transform, extension } = urlParts
  const formatOnly = transform === `f_${asset.format}`

  if (transform && !formatOnly)
    return { kind: 'unsupported', reason: `transformation: ${value}` }
  if (extension.toLowerCase() !== asset.format.toLowerCase())
    return { kind: 'unsupported', reason: `format change: ${value}` }

  return {
    kind: 'rewrite',
    value: deliveryUrl(cloudName, asset),
    oldPublicId: publicId,
    ...(transform ? { dropped: transform } : {}),
  }
}

export interface FieldVisit {
  path: string
  value: string
}

/** Every string leaf of a document with its dotted `$set` path. */
export function collectStrings(value: unknown, path = ''): FieldVisit[] {
  if (typeof value === 'string') return [{ path, value }]
  if (Array.isArray(value))
    return value.flatMap((item, index) =>
      collectStrings(item, path ? `${path}.${index}` : String(index))
    )
  if (
    value &&
    typeof value === 'object' &&
    !(value instanceof Date) &&
    !('_bsontype' in value)
  )
    return Object.entries(value).flatMap(([key, item]) =>
      collectStrings(item, path ? `${path}.${key}` : key)
    )

  return []
}

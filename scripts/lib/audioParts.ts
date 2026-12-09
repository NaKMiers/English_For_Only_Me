import { readdir, readFile, stat } from 'node:fs/promises'
import path from 'node:path'

import { matchesFilters } from './transcriptTargets'

export const IELTS_TOPIC_SLUG = 'ielts-listening'

export interface AudioPart {
  /** Unique id, also the Cloudinary public id (topic prefix for non-IELTS). */
  id: string
  /** The file's base name, which is also its key in titles.json. */
  fileId: string
  /** Which section the lesson goes in: "cam:21" or "title:<normalised name>". */
  sectionKey: string
  /** The section title to create when the topic has no such section yet. */
  sectionTitle: string
  /** Display position inside the section (test 1 part 1 first). */
  order: number
  mp3Path: string
  srtPath: string
  /** The lesson title (the line in <id>.name.txt), or null when not there. */
  name: string | null
  hasSrt: boolean
}

async function exists(file: string): Promise<boolean> {
  try {
    await stat(file)

    return true
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return false

    throw error
  }
}

function byNumber(a: string, b: string) {
  return Number(a.replace(/\D/g, '')) - Number(b.replace(/\D/g, ''))
}

async function listDirs(parent: string, pattern: RegExp): Promise<string[]> {
  const entries = await readdir(parent, { withFileTypes: true })

  return entries
    .filter(entry => entry.isDirectory() && pattern.test(entry.name))
    .map(entry => entry.name)
    .sort(byNumber)
}

export function partOrder(test: number, part: number): number {
  return (test - 1) * 4 + (part - 1)
}

async function readName(file: string): Promise<string | null> {
  if (!(await exists(file))) return null

  const line = (await readFile(file, 'utf8')).split('\n')[0]?.trim() ?? ''

  return line.length > 0 ? line : null
}

// "Cam 21 (2026)" -> 21, "cam3" -> 3, "Cambridge 5" -> null.
export function camNumberFromSectionTitle(title: string): number | null {
  const match = /^cam\s*0*(\d+)\b/i.exec(title.trim())

  return match ? Number(match[1]) : null
}

// "Recent Actual Test 1 To 8" and "recent-actual-test-1-to-8" are the same.
export function normalizeSectionTitle(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

// How a saved section is matched to a part: Cam sections by their number
// (the year in the title does not matter), "Recent Actual Test A to B" by its
// two numbers (a folder named ...-29-34 matches the title "... 29 To 34"), and
// anything else by its normalised name.
export function sectionKeyFromTitle(title: string): string {
  const cam = camNumberFromSectionTitle(title)

  if (cam !== null) return `cam:${cam}`

  // A section named only "15" is the same as "Section 15".
  const normalised = normalizeSectionTitle(title).replace(
    /^(\d+)$/,
    'section $1'
  )
  const recent = /^recent actual test (\d+)(?: to)? (\d+)$/.exec(normalised)

  return recent ? `recent:${recent[1]}-${recent[2]}` : `title:${normalised}`
}

export function camSectionKey(cam: number): string {
  return `cam:${cam}`
}

// "recent-actual-test-1-to-8" -> "Recent Actual Test 1 To 8", and
// "recent-actual-test-29-34" -> "Recent Actual Test 29 To 34".
export function titleFromFolderName(folder: string): string {
  return folder
    .split('-')
    .map(word => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ')
    .replace(/(\d+) (\d+)$/, '$1 To $2')
}

// "IELTS Recent Actual Test 7 - Part 3" -> 7 * 10 + 3, to sort a flat folder.
export function lessonSortKey(title: string | undefined): number | null {
  const match = /test\s*(\d+)\s*-\s*part\s*(\d+)/i.exec(title ?? '')

  return match ? Number(match[1]) * 10 + Number(match[2]) : null
}

async function readLessonTitles(root: string): Promise<Map<string, string>> {
  const titles = new Map<string, string>()
  const file = path.join(root, 'titles.json')

  if (!(await exists(file))) return titles

  const index = JSON.parse(await readFile(file, 'utf8')) as Record<
    string,
    { title?: string }
  >

  for (const [id, entry] of Object.entries(index))
    if (entry.title) titles.set(id, entry.title)

  return titles
}

async function findCamParts(
  root: string,
  filters: string[]
): Promise<AudioPart[]> {
  const parts: AudioPart[] = []

  for (const camDir of await listDirs(root, /^cam\d+$/)) {
    const cam = Number(camDir.slice(3))

    for (const testDir of await listDirs(
      path.join(root, camDir),
      /^test-\d$/
    )) {
      const test = Number(testDir.slice(5))
      const testRoot = path.join(root, camDir, testDir)

      for (const partDir of await listDirs(testRoot, /^part-\d$/)) {
        const part = Number(partDir.slice(5))
        const id = `cam${cam}-test-${test}-part-${part}`
        const base = path.join(testRoot, partDir, id)

        if (!matchesFilters(id, filters)) continue
        if (!(await exists(`${base}.mp3`))) continue

        parts.push({
          id,
          fileId: id,
          sectionKey: camSectionKey(cam),
          sectionTitle: `Cam ${cam}`,
          order: partOrder(test, part),
          mp3Path: `${base}.mp3`,
          srtPath: `${base}.srt`,
          name: await readName(`${base}.name.txt`),
          hasSrt: await exists(`${base}.srt`),
        })
      }
    }
  }

  return parts
}

// The Recent Actual Test folders are flat: <folder>/<id>.mp3 next to its .srt
// and .name.txt. The folder is the section; the lesson order comes from the
// "Test N - Part P" titles in titles.json (files with no title go last).
async function findFlatParts(
  root: string,
  filters: string[]
): Promise<AudioPart[]> {
  const titles = await readLessonTitles(root)
  const parts: AudioPart[] = []

  for (const folder of await listDirs(root, /^recent-actual-test-/)) {
    const sectionTitle = titleFromFolderName(folder)
    const names = (await readdir(path.join(root, folder)))
      .filter(file => file.endsWith('.mp3'))
      .map(file => file.slice(0, -'.mp3'.length))
    const wanted = names.filter(
      id => matchesFilters(id, filters) || matchesFilters(folder, filters)
    )
    const ranked = wanted
      .map(id => ({ id, key: lessonSortKey(titles.get(id)) ?? Infinity }))
      .sort((a, b) => a.key - b.key || a.id.localeCompare(b.id))

    for (const [order, { id }] of ranked.entries()) {
      const base = path.join(root, folder, id)

      parts.push({
        id,
        fileId: id,
        sectionKey: sectionKeyFromTitle(sectionTitle),
        sectionTitle,
        order,
        mp3Path: `${base}.mp3`,
        srtPath: `${base}.srt`,
        name: await readName(`${base}.name.txt`),
        hasSrt: await exists(`${base}.srt`),
      })
    }
  }

  return parts
}

// The other topics keep one folder in tools/audios named like the topic slug:
// either the lessons sit right in it (one "Main" section) or in a folder per
// section ("section 1", "section 2", ...). The lesson order is the "order"
// in the topic's titles.json.
const FLAT_TOPIC_SECTION = 'Main'

// Topics whose folder in tools/audios is not named like the topic slug.
const TOPIC_FOLDERS: Record<string, string> = {
  'medical-english-oet': 'medical-english',
}

export function topicFolderName(topicSlug: string): string {
  return TOPIC_FOLDERS[topicSlug] ?? topicSlug
}

async function readTopicOrder(root: string): Promise<Map<string, number>> {
  const orders = new Map<string, number>()
  const file = path.join(root, 'titles.json')

  if (!(await exists(file))) return orders

  const index = JSON.parse(await readFile(file, 'utf8')) as Record<
    string,
    { order?: number }
  >

  for (const [id, entry] of Object.entries(index))
    if (typeof entry.order === 'number') orders.set(id, entry.order)

  return orders
}

// The id is the Cloudinary public id, which must stay URL-safe: a folder such as
// "section 1" must not leave a space in it.
export function topicPartId(topicSlug: string, fileId: string): string {
  return `${topicSlug}-${fileId}`.replace(/[^A-Za-z0-9._-]+/g, '-')
}

// titles.json keys are "<folder>/<file>" in some topics (the same file name
// can then sit in two folders), plain "<file>" in the others.
function titlesKey(
  orders: Map<string, number>,
  folder: string,
  fileName: string
) {
  return orders.has(`${folder}/${fileName}`)
    ? `${folder}/${fileName}`
    : fileName
}

async function findTopicParts(
  root: string,
  topicSlug: string,
  filters: string[]
): Promise<AudioPart[]> {
  const topicRoot = path.join(root, topicFolderName(topicSlug))

  if (!(await exists(topicRoot))) return []

  const orders = await readTopicOrder(topicRoot)
  const entries = await readdir(topicRoot, { withFileTypes: true })
  const folders = entries
    .filter(entry => entry.isDirectory())
    .map(entry => entry.name)
    .sort(byNumber)
  const hasFlatMp3 = entries.some(
    entry => entry.isFile() && entry.name.endsWith('.mp3')
  )
  const sections: { folder: string; title: string }[] = [
    ...(hasFlatMp3 ? [{ folder: '', title: FLAT_TOPIC_SECTION }] : []),
    ...folders.map(folder => ({
      folder,
      title: titleFromFolderName(folder.replace(/\s+/g, '-')),
    })),
  ]
  const parts: AudioPart[] = []

  for (const section of sections) {
    const dir = path.join(topicRoot, section.folder)
    const folderFilter = section.folder.toLowerCase().replace(/\s+/g, '-')
    const fileIds = (await readdir(dir))
      .filter(file => file.endsWith('.mp3'))
      .map(file => file.slice(0, -'.mp3'.length))
      .filter(
        id =>
          matchesFilters(id, filters) ||
          (folderFilter !== '' && matchesFilters(folderFilter, filters))
      )
      .sort(
        (a, b) =>
          (orders.get(titlesKey(orders, section.folder, a)) ?? Infinity) -
            (orders.get(titlesKey(orders, section.folder, b)) ?? Infinity) ||
          a.localeCompare(b)
      )

    for (const [order, fileName] of fileIds.entries()) {
      const base = path.join(dir, fileName)
      const key = titlesKey(orders, section.folder, fileName)

      parts.push({
        id: topicPartId(topicSlug, key.replace('/', '-')),
        fileId: key,
        sectionKey: sectionKeyFromTitle(section.title),
        sectionTitle: section.title,
        order,
        mp3Path: `${base}.mp3`,
        srtPath: `${base}.srt`,
        name: await readName(`${base}.name.txt`),
        hasSrt: await exists(`${base}.srt`),
      })
    }
  }

  return parts
}

// Every part that has its audio. The IELTS Listening topic: the Cambridge books
// (camN/test-T/part-P/) first, then the flat Recent Actual Test folders. Any
// other topic: its own folder (see findTopicParts). Missing pieces are
// reported by the caller.
export async function findAudioParts(
  root: string,
  filters: string[],
  topicSlug: string = IELTS_TOPIC_SLUG
): Promise<AudioPart[]> {
  if (topicSlug !== IELTS_TOPIC_SLUG)
    return findTopicParts(root, topicSlug, filters)

  return [
    ...(await findCamParts(root, filters)),
    ...(await findFlatParts(root, filters)),
  ]
}

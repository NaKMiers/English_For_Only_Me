import { readdir, readFile, stat } from 'node:fs/promises'
import path from 'node:path'

export interface LessonKey {
  cam: number
  test: number
  part: number
}

export interface TranscriptTarget {
  id: string
  key: LessonKey
  textPath: string
}

export interface FindTargetsOptions {
  filters: string[]
  force: boolean
}

// The title of the collapsible box that holds the plain transcript.
export const TRANSCRIPT_TITLE_PATTERN =
  /full audio\s*(?:&|and)\s*plain transcript/i

// Matches "cam21-test-1-part-1", "cam-19-test-2-part-1" and the older
// "ielts-cambridge-14-test-1-section-1" spellings, inside a slug or a URL.
const LESSON_KEY_PATTERN =
  /(?:ielts-)?(?:cambridge-|cam-?)(\d+)-test-(\d)-(?:part|section)-(\d)/i

const UI_LINE = /^(copy|copied|copy text|close|show|hide|expand|collapse)$/i

export function parseLessonKey(value: string): LessonKey | null {
  const match = LESSON_KEY_PATTERN.exec(value)

  if (!match) return null

  return {
    cam: Number(match[1]),
    test: Number(match[2]),
    part: Number(match[3]),
  }
}

export function formatLessonKey({ cam, test, part }: LessonKey): string {
  return `cam${cam}-test-${test}-part-${part}`
}

// "cam21" matches every part of cam 21, "cam21-test-1" one test, a full id one
// part. "cam2" must not match cam 21, so the match is on whole segments.
export function matchesFilters(id: string, filters: string[]): boolean {
  if (filters.length === 0) return true

  return filters.some(filter => id === filter || id.startsWith(`${filter}-`))
}

export function cleanTranscript(raw: string): string {
  return raw
    .replace(/\r\n?/g, '\n')
    .replace(/[\u00a0\u200b]/g, ' ')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .split('\n')
    .map(line => line.replace(/\s+/g, ' ').trim())
    .filter(
      line =>
        line.length > 0 &&
        !UI_LINE.test(line) &&
        !(TRANSCRIPT_TITLE_PATTERN.test(line) && line.length < 60)
    )
    .join('\n')
}

async function listDirs(parent: string, pattern: RegExp): Promise<string[]> {
  const entries = await readdir(parent, { withFileTypes: true })

  return entries
    .filter(entry => entry.isDirectory() && pattern.test(entry.name))
    .map(entry => entry.name)
    .sort((a, b) => Number(a.replace(/\D/g, '')) - Number(b.replace(/\D/g, '')))
}

async function isBlankOrMissing(file: string): Promise<boolean> {
  try {
    if ((await stat(file)).size === 0) return true

    return (await readFile(file, 'utf8')).trim().length === 0
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return true

    throw error
  }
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

// Walks <root>/camN/test-T/part-P/ and returns the parts that have an audio
// file and still need a transcript (no .txt, or an empty one), unless forced.
export async function findTranscriptTargets(
  root: string,
  { filters, force }: FindTargetsOptions
): Promise<TranscriptTarget[]> {
  const targets: TranscriptTarget[] = []

  for (const camDir of await listDirs(root, /^cam\d+$/)) {
    const cam = Number(camDir.slice(3))

    for (const testDir of await listDirs(
      path.join(root, camDir),
      /^test-\d$/
    )) {
      const test = Number(testDir.slice(5))
      const testRoot = path.join(root, camDir, testDir)

      for (const partDir of await listDirs(testRoot, /^part-\d$/)) {
        const key: LessonKey = { cam, test, part: Number(partDir.slice(5)) }
        const id = formatLessonKey(key)
        const base = path.join(testRoot, partDir, id)

        if (!matchesFilters(id, filters)) continue
        if (!(await exists(`${base}.mp3`))) continue

        const textPath = `${base}.txt`

        if (force || (await isBlankOrMissing(textPath)))
          targets.push({ id, key, textPath })
      }
    }
  }

  return targets
}

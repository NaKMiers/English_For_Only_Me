import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import {
  cleanTranscript,
  findTranscriptTargets,
  formatLessonKey,
  matchesFilters,
  parseLessonKey,
} from './transcriptTargets'

describe('parseLessonKey', () => {
  it.each([
    ['cam21-test-1-part-1.2364', { cam: 21, test: 1, part: 1 }],
    [
      'https://dailydictation.com/exercises/ielts-listening/cam21-test-1-part-4.2367/listen-and-type',
      { cam: 21, test: 1, part: 4 },
    ],
    ['cam-19-test-2-part-3', { cam: 19, test: 2, part: 3 }],
    ['ielts-cambridge-14-test-1-section-2', { cam: 14, test: 1, part: 2 }],
    ['Cam3-Test-4-Part-4', { cam: 3, test: 4, part: 4 }],
  ])('reads %s', (value, expected) => {
    expect(parseLessonKey(value)).toEqual(expected)
  })

  it('returns null for lessons that are not a Cambridge part', () => {
    expect(parseLessonKey('ielts-listening-27')).toBeNull()
    expect(parseLessonKey('ielts-recent-actual-test-7-part-1')).toBeNull()
  })

  it('formats the id used by the folders and files', () => {
    expect(formatLessonKey({ cam: 21, test: 1, part: 4 })).toBe(
      'cam21-test-1-part-4'
    )
  })
})

describe('matchesFilters', () => {
  const id = 'cam21-test-1-part-1'

  it('matches everything without filters', () => {
    expect(matchesFilters(id, [])).toBe(true)
  })

  it('matches a cam, a test or a full id', () => {
    expect(matchesFilters(id, ['cam21'])).toBe(true)
    expect(matchesFilters(id, ['cam21-test-1'])).toBe(true)
    expect(matchesFilters(id, [id])).toBe(true)
  })

  it('does not match another cam that shares a prefix', () => {
    expect(matchesFilters(id, ['cam2'])).toBe(false)
    expect(matchesFilters(id, ['cam21-test-2'])).toBe(false)
  })
})

describe('cleanTranscript', () => {
  it('keeps one trimmed sentence per line and drops the box chrome', () => {
    const raw =
      '  Full Audio & Plain Transcript \r\nCopy\n\nHello,   Oyster Bay.\n\u00a0\nIt\u2019s \u201cfine\u201d.\nClose\n'

    expect(cleanTranscript(raw)).toBe('Hello, Oyster Bay.\nIt\'s "fine".')
  })

  it('keeps a sentence that merely mentions a transcript', () => {
    expect(cleanTranscript('Please read the plain transcript now.')).toBe(
      'Please read the plain transcript now.'
    )
  })
})

describe('findTranscriptTargets', () => {
  let root: string

  async function addPart(
    cam: number,
    test: number,
    part: number,
    text: string | null,
    withAudio = true
  ) {
    const id = `cam${cam}-test-${test}-part-${part}`
    const dir = path.join(root, `cam${cam}`, `test-${test}`, `part-${part}`)

    await mkdir(dir, { recursive: true })
    if (withAudio) await writeFile(path.join(dir, `${id}.mp3`), 'audio')
    if (text !== null) await writeFile(path.join(dir, `${id}.txt`), text)
  }

  beforeEach(async () => {
    root = await mkdtemp(path.join(tmpdir(), 'transcript-targets-'))
  })

  afterEach(async () => {
    await rm(root, { recursive: true, force: true })
  })

  it('returns only parts with audio and a missing or blank transcript', async () => {
    await addPart(3, 1, 1, '')
    await addPart(3, 1, 2, '   \n')
    await addPart(3, 1, 3, null)
    await addPart(3, 1, 4, 'Already written by hand.')
    await addPart(3, 2, 1, '', false)
    await addPart(21, 1, 1, '')

    const targets = await findTranscriptTargets(root, {
      filters: [],
      force: false,
    })

    expect(targets.map(target => target.id)).toEqual([
      'cam3-test-1-part-1',
      'cam3-test-1-part-2',
      'cam3-test-1-part-3',
      'cam21-test-1-part-1',
    ])
    expect(targets[2]?.textPath).toBe(
      path.join(root, 'cam3', 'test-1', 'part-3', 'cam3-test-1-part-3.txt')
    )
  })

  it('applies filters and lets force include written transcripts', async () => {
    await addPart(3, 1, 1, '')
    await addPart(3, 1, 4, 'Already written by hand.')
    await addPart(21, 1, 1, '')

    const forced = await findTranscriptTargets(root, {
      filters: ['cam3'],
      force: true,
    })

    expect(forced.map(target => target.id)).toEqual([
      'cam3-test-1-part-1',
      'cam3-test-1-part-4',
    ])
  })
})

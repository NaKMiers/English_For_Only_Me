import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import {
  camNumberFromSectionTitle,
  findAudioParts,
  lessonSortKey,
  normalizeSectionTitle,
  partOrder,
  sectionKeyFromTitle,
  titleFromFolderName,
} from './audioParts'

describe('camNumberFromSectionTitle', () => {
  it.each([
    ['Cam 21 (2026)', 21],
    ['cam3', 3],
    ['  Cam 09 (2013) ', 9],
    ['CAM 14', 14],
  ])('reads %s', (title, expected) => {
    expect(camNumberFromSectionTitle(title)).toBe(expected)
  })

  it('returns null when the title is not a cam section', () => {
    expect(camNumberFromSectionTitle('Cambridge 5')).toBeNull()
    expect(camNumberFromSectionTitle('Recent Actual Test 1 to 8')).toBeNull()
  })
})

describe('section keys', () => {
  it('matches Cam sections by number and the others by normalised name', () => {
    expect(sectionKeyFromTitle('Cam 21 (2026)')).toBe('cam:21')
    expect(sectionKeyFromTitle('15')).toBe(sectionKeyFromTitle('Section 15'))
    expect(sectionKeyFromTitle('Recent Actual Test 1 To 8')).toBe(
      sectionKeyFromTitle('recent-actual-test-1-to-8')
    )
    expect(normalizeSectionTitle(' Recent  Actual-Test 29 to 34 ')).toBe(
      'recent actual test 29 to 34'
    )
    // The folder has no "to", the saved section title has.
    expect(sectionKeyFromTitle('recent-actual-test-29-34')).toBe(
      sectionKeyFromTitle('Recent Actual Test 29 To 34')
    )
    expect(sectionKeyFromTitle('Other Section')).toBe('title:other section')
  })

  it('builds a title from a folder name and a sort key from a lesson title', () => {
    expect(titleFromFolderName('recent-actual-test-1-to-8')).toBe(
      'Recent Actual Test 1 To 8'
    )
    expect(titleFromFolderName('recent-actual-test-29-34')).toBe(
      'Recent Actual Test 29 To 34'
    )
    expect(lessonSortKey('IELTS Recent Actual Test 7 - Part 3')).toBe(73)
    expect(lessonSortKey('IELTS Recent Actual Test 29 - Part 1')).toBe(291)
    expect(lessonSortKey(undefined)).toBeNull()
  })
})

describe('partOrder', () => {
  it('orders test 1 part 1 first and test 4 part 4 last', () => {
    expect(partOrder(1, 1)).toBe(0)
    expect(partOrder(1, 4)).toBe(3)
    expect(partOrder(2, 1)).toBe(4)
    expect(partOrder(4, 4)).toBe(15)
  })
})

describe('findAudioParts', () => {
  let root: string

  async function addPart(
    cam: number,
    test: number,
    part: number,
    files: { mp3?: boolean; srt?: boolean; name?: string }
  ) {
    const id = `cam${cam}-test-${test}-part-${part}`
    const dir = path.join(root, `cam${cam}`, `test-${test}`, `part-${part}`)

    await mkdir(dir, { recursive: true })
    if (files.mp3 !== false) await writeFile(path.join(dir, `${id}.mp3`), 'a')
    if (files.srt) await writeFile(path.join(dir, `${id}.srt`), 's')
    if (files.name !== undefined)
      await writeFile(path.join(dir, `${id}.name.txt`), files.name)
  }

  beforeEach(async () => {
    root = await mkdtemp(path.join(tmpdir(), 'audio-parts-'))
  })

  afterEach(async () => {
    await rm(root, { recursive: true, force: true })
  })

  it('returns parts in cam, test, part order with their title and srt flag', async () => {
    await addPart(21, 1, 2, { srt: true, name: 'Becoming a Makeup Artist\n' })
    await addPart(3, 4, 1, { srt: false, name: '' })
    await addPart(21, 1, 1, { srt: true, name: 'Beginner Sailing\n' })
    await addPart(9, 1, 1, { mp3: false, srt: true, name: 'No audio' })

    const parts = await findAudioParts(root, [])

    expect(parts.map(part => part.id)).toEqual([
      'cam3-test-4-part-1',
      'cam21-test-1-part-1',
      'cam21-test-1-part-2',
    ])
    expect(parts[0]).toMatchObject({
      name: null,
      hasSrt: false,
      order: 12,
      sectionKey: 'cam:3',
      sectionTitle: 'Cam 3',
    })
    expect(parts[1]).toMatchObject({ name: 'Beginner Sailing', hasSrt: true })
  })

  it('keeps only the parts a filter names', async () => {
    await addPart(2, 1, 1, { srt: true, name: 'Cam two' })
    await addPart(21, 1, 1, { srt: true, name: 'Cam twenty-one' })

    expect((await findAudioParts(root, ['cam2'])).map(p => p.id)).toEqual([
      'cam2-test-1-part-1',
    ])
    expect((await findAudioParts(root, ['cam21'])).map(p => p.id)).toEqual([
      'cam21-test-1-part-1',
    ])
  })

  it('reads the flat Recent Actual Test folders in lesson order', async () => {
    const folder = path.join(root, 'recent-actual-test-1-to-8')

    await mkdir(folder, { recursive: true })
    for (const id of ['b-lesson', 'a-lesson', 'no-title'])
      await writeFile(path.join(folder, `${id}.mp3`), 'a')
    await writeFile(path.join(folder, 'a-lesson.name.txt'), 'Second\n')
    await writeFile(path.join(folder, 'b-lesson.srt'), 's')
    await writeFile(
      path.join(root, 'titles.json'),
      JSON.stringify({
        'a-lesson': { title: 'IELTS Recent Actual Test 2 - Part 1' },
        'b-lesson': { title: 'IELTS Recent Actual Test 1 - Part 4' },
      })
    )

    const parts = await findAudioParts(root, ['recent'])

    expect(parts.map(part => part.id)).toEqual([
      'b-lesson',
      'a-lesson',
      'no-title',
    ])
    expect(parts.map(part => part.order)).toEqual([0, 1, 2])
    expect(parts[1]).toMatchObject({
      name: 'Second',
      sectionKey: 'recent:1-8',
      sectionTitle: 'Recent Actual Test 1 To 8',
    })
    expect(parts[0]?.hasSrt).toBe(true)
    expect(await findAudioParts(root, ['cam3'])).toEqual([])
  })

  it('reads another topic: flat lessons go to Main, section folders to their section', async () => {
    const flat = path.join(root, 'numbers')
    const sectioned = path.join(root, 'toefl-listening')

    await mkdir(flat, { recursive: true })
    await mkdir(path.join(sectioned, 'section 2'), { recursive: true })
    await mkdir(path.join(sectioned, 'section 10'), { recursive: true })
    for (const id of ['b', 'a'])
      await writeFile(path.join(flat, `${id}.mp3`), 'a')
    await writeFile(
      path.join(flat, 'titles.json'),
      JSON.stringify({ a: { order: 2 }, b: { order: 1 } })
    )
    await writeFile(path.join(flat, 'a.name.txt'), 'Alpha\n')
    await writeFile(path.join(sectioned, 'section 2', 'x.mp3'), 'a')
    await writeFile(path.join(sectioned, 'section 10', 'y.mp3'), 'a')

    const numbers = await findAudioParts(root, [], 'numbers')

    expect(numbers.map(part => part.id)).toEqual(['numbers-b', 'numbers-a'])
    expect(numbers[1]).toMatchObject({
      fileId: 'a',
      name: 'Alpha',
      order: 1,
      sectionKey: 'title:main',
      sectionTitle: 'Main',
    })

    const toefl = await findAudioParts(root, [], 'toefl-listening')

    expect(toefl.map(part => part.sectionTitle)).toEqual([
      'Section 2',
      'Section 10',
    ])
    expect(
      (await findAudioParts(root, ['section-10'], 'toefl-listening')).map(
        part => part.id
      )
    ).toEqual(['toefl-listening-y'])
    expect(toefl.every(part => /^[\w.-]+$/.test(part.id))).toBe(true)
    expect(await findAudioParts(root, [], 'spelling-names')).toEqual([])
  })
})

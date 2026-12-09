import { describe, expect, test } from 'vitest'

import {
  fitUnderLimit,
  renamedFor,
  sideSteps,
  squareCrop,
} from './prepareThumbnail'

const blobOf = (size: number) => new Blob([new Uint8Array(size)])

describe('squareCrop', () => {
  test('takes the middle square of a wide picture', () => {
    expect(squareCrop(4000, 3000, 512)).toEqual({
      outSide: 512,
      side: 3000,
      sx: 500,
      sy: 0,
    })
  })

  test('takes the middle square of a tall picture', () => {
    expect(squareCrop(1000, 3000, 512)).toMatchObject({ sx: 0, sy: 1000 })
  })

  test('never draws bigger than the source', () => {
    expect(squareCrop(300, 200, 512).outSide).toBe(200)
  })
})

describe('sideSteps', () => {
  test('shrinks by a quarter down to the minimum', () => {
    expect(sideSteps(512)).toEqual([512, 384, 288, 216, 162])
  })

  test('always has at least the start side', () => {
    expect(sideSteps(64)).toEqual([64])
  })
})

describe('fitUnderLimit', () => {
  test('keeps the biggest side and best quality that fits', async () => {
    const calls: Array<[number, number]> = []
    const blob = await fitUnderLimit(
      async (side, quality) => {
        calls.push([side, quality])

        return blobOf(side === 512 && quality > 0.8 ? 900 : 100)
      },
      512,
      500
    )

    expect(blob?.size).toBe(100)
    expect(calls).toEqual([
      [512, 0.86],
      [512, 0.72],
    ])
  })

  test('shrinks the side when no quality fits', async () => {
    const blob = await fitUnderLimit(
      async side => blobOf(side >= 384 ? 900 : 100),
      512,
      500
    )

    expect(blob?.size).toBe(100)
  })

  test('gives up with null when nothing fits or nothing encodes', async () => {
    expect(await fitUnderLimit(async () => blobOf(900), 512, 500)).toBeNull()
    expect(await fitUnderLimit(async () => null, 512, 500)).toBeNull()
  })
})

describe('renamedFor', () => {
  test('swaps the extension and keeps the base name', () => {
    expect(renamedFor(new File([], 'my.photo.PNG'), 'webp')).toBe(
      'my.photo.webp'
    )
    expect(renamedFor(new File([], ''), 'jpg')).toBe('thumbnail.jpg')
  })
})

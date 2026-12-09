import { afterEach, describe, expect, test, vi } from 'vitest'

const findOneAndUpdate = vi.fn()

vi.mock('@/models/dictation/DictationVideoModel', () => ({
  DictationVideoModel: {
    findOneAndUpdate: (...args: unknown[]) => ({
      lean: () => findOneAndUpdate(...args),
    }),
  },
}))

const { replaceLessonAudio } = await import('./replaceLessonAudio')

const NEW_FILE = {
  audioPublicId: 'english-for-only-me/dictation/audio/new',
  audioUrl:
    'https://res.cloudinary.com/demo/video/upload/english-for-only-me/dictation/audio/new.mp3',
  durationSeconds: 40,
}

const BEFORE = {
  _id: 'v1',
  audioPublicId: 'english-for-only-me/dictation/audio/old',
  audioUrl:
    'https://res.cloudinary.com/demo/video/upload/english-for-only-me/dictation/audio/old.mp3',
  createdAt: new Date('2026-01-01'),
  durationSeconds: 20,
  sourceType: 'audio',
  status: 'ready',
  title: 'Story',
  transcriptStatus: 'manualAdded',
  updatedAt: new Date('2026-01-01'),
}

afterEach(() => vi.clearAllMocks())

describe('replaceLessonAudio', () => {
  test('points the lesson at the new file, then deletes the old one', async () => {
    const destroyAsset = vi.fn(async () => true)
    findOneAndUpdate.mockResolvedValue(BEFORE)

    const video = await replaceLessonAudio('v1', NEW_FILE, { destroyAsset })

    expect(findOneAndUpdate).toHaveBeenCalledWith(
      { _id: 'v1', sourceType: 'audio', status: { $ne: 'archived' } },
      { $set: NEW_FILE },
      { returnDocument: 'before' }
    )
    expect(destroyAsset).toHaveBeenCalledWith(
      'english-for-only-me/dictation/audio/old',
      'video'
    )
    expect(video).toMatchObject({ id: 'v1', ...NEW_FILE })
  })

  test('re-saving the same file deletes nothing', async () => {
    const destroyAsset = vi.fn(async () => true)
    findOneAndUpdate.mockResolvedValue({
      ...BEFORE,
      audioPublicId: NEW_FILE.audioPublicId,
    })

    await replaceLessonAudio('v1', NEW_FILE, { destroyAsset })

    expect(destroyAsset).not.toHaveBeenCalled()
  })

  test('a missing, archived or YouTube lesson is not found', async () => {
    const destroyAsset = vi.fn(async () => true)
    findOneAndUpdate.mockResolvedValue(null)

    await expect(
      replaceLessonAudio('v1', NEW_FILE, { destroyAsset })
    ).resolves.toBeNull()
    expect(destroyAsset).not.toHaveBeenCalled()
  })
})

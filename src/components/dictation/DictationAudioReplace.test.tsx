import { act, fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, test, vi } from 'vitest'

const upload = vi.fn()
const replace = vi.fn()

vi.mock('@/requests/dictationImportsApi', () => ({
  replaceDictationAudioApi: (...args: unknown[]) => replace(...args),
  uploadDictationAudioApi: (...args: unknown[]) => upload(...args),
}))

const { DictationAudioReplace } = await import('./DictationAudioReplace')

const UPLOADED = {
  audioPublicId: 'english-for-only-me/dictation/audio/new',
  audioUrl:
    'https://res.cloudinary.com/demo/video/upload/v2/english-for-only-me/dictation/audio/new.mp3',
  durationSeconds: 30,
}

function pick(container: HTMLElement, file: File) {
  const input = container.querySelector(
    'input[type="file"]'
  ) as HTMLInputElement

  fireEvent.change(input, { target: { files: [file] } })
}

beforeEach(() => {
  upload.mockReset()
  replace.mockReset()
})

describe('DictationAudioReplace', () => {
  test('asks first, then uploads and points the lesson at the new file', async () => {
    const onReplaced = vi.fn()
    upload.mockResolvedValue(UPLOADED)
    replace.mockResolvedValue({ video: { id: 'v1' } })
    const { container } = render(
      <DictationAudioReplace
        onReplaced={onReplaced}
        videoId="v1"
      />
    )

    pick(container, new File(['x'], 'New take.mp3', { type: 'audio/mpeg' }))

    expect(upload).not.toHaveBeenCalled()
    // Named on the row and in the confirm dialog.
    expect(screen.getAllByText(/New take\.mp3/).length).toBeGreaterThan(0)

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Replace' }))
    })

    expect(replace).toHaveBeenCalledWith('v1', UPLOADED)
    expect(onReplaced).toHaveBeenCalledWith({ id: 'v1' })
    expect(screen.getByText(/Audio replaced/)).toBeTruthy()
  })

  test('cancel keeps the current file', () => {
    const { container } = render(
      <DictationAudioReplace
        onReplaced={vi.fn()}
        videoId="v1"
      />
    )

    pick(container, new File(['x'], 'b.mp3', { type: 'audio/mpeg' }))
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))

    expect(upload).not.toHaveBeenCalled()
  })

  test('Try again after a failed save does not upload twice', async () => {
    upload.mockResolvedValue(UPLOADED)
    replace
      .mockRejectedValueOnce(new Error('Server says no'))
      .mockResolvedValueOnce({ video: { id: 'v1' } })
    const { container } = render(
      <DictationAudioReplace
        onReplaced={vi.fn()}
        videoId="v1"
      />
    )

    pick(container, new File(['x'], 'c.mp3', { type: 'audio/mpeg' }))
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Replace' }))
    })
    expect(screen.getByText('Server says no')).toBeTruthy()

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    })

    expect(upload).toHaveBeenCalledTimes(1)
    expect(replace).toHaveBeenCalledTimes(2)
  })
})

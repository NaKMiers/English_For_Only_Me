import { act, fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, test, vi } from 'vitest'

const upload = vi.fn()
const create = vi.fn()

vi.mock('@/requests/dictationImportsApi', () => ({
  createDictationAudioLessonApi: (...args: unknown[]) => create(...args),
  uploadDictationAudioApi: (...args: unknown[]) => upload(...args),
}))

const { DictationAudioImportForm, titleFromFileName } =
  await import('./DictationAudioImportForm')

const UPLOADED = {
  audioPublicId: 'dictation/audio/a',
  audioUrl:
    'https://res.cloudinary.com/demo/video/upload/v1/dictation/audio/a.mp3',
  durationSeconds: 12,
}

function pick(container: HTMLElement, file: File) {
  const input = container.querySelector(
    'input[type="file"]'
  ) as HTMLInputElement

  fireEvent.change(input, { target: { files: [file] } })
}

beforeEach(() => {
  upload.mockReset()
  create.mockReset()
})

describe('titleFromFileName', () => {
  test('turns a file name into a readable title', () => {
    expect(titleFromFileName('the-lost-key_01.mp3')).toBe('the lost key 01')
  })
})

describe('DictationAudioImportForm', () => {
  test('rejects a wrong file type next to the button', () => {
    const { container } = render(<DictationAudioImportForm onSaved={vi.fn()} />)

    pick(container, new File(['x'], 'a.wav', { type: 'audio/wav' }))

    expect(screen.getByText('Choose an mp3 or m4a file.')).toBeTruthy()
  })

  test('uploads, saves, and pre-fills the title from the file', async () => {
    const onSaved = vi.fn()
    const onBusyChange = vi.fn()
    upload.mockResolvedValue(UPLOADED)
    create.mockResolvedValue({ video: { id: 'v1' } })
    const { container } = render(
      <DictationAudioImportForm
        onBusyChange={onBusyChange}
        onSaved={onSaved}
      />
    )

    pick(container, new File(['x'], 'short-story.mp3', { type: 'audio/mpeg' }))
    expect((screen.getByLabelText('Title') as HTMLInputElement).value).toBe(
      'short story'
    )

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Save Audio/ }))
    })

    expect(create).toHaveBeenCalledWith({ ...UPLOADED, title: 'short story' })
    expect(onSaved).toHaveBeenCalledWith({ id: 'v1' })
    expect(onBusyChange).toHaveBeenCalledWith(true)
    expect(onBusyChange).toHaveBeenLastCalledWith(false)
  })

  test('a failed save retries without uploading the file again', async () => {
    upload.mockResolvedValue(UPLOADED)
    create
      .mockRejectedValueOnce(new Error('Server says no'))
      .mockResolvedValueOnce({ video: { id: 'v1' } })
    const { container } = render(<DictationAudioImportForm onSaved={vi.fn()} />)

    pick(container, new File(['x'], 'a.mp3', { type: 'audio/mpeg' }))

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Save Audio/ }))
    })
    expect(screen.getByText('Server says no')).toBeTruthy()

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Save Audio/ }))
    })

    expect(upload).toHaveBeenCalledTimes(1)
    expect(create).toHaveBeenCalledTimes(2)
  })
})

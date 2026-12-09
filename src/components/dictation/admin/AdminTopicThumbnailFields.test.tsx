import { act, fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, test, vi } from 'vitest'

const uploadAction = vi.fn()
const prepare = vi.fn()

// jsdom has no canvas: the crop and compress step is covered in its own test.
vi.mock('@/lib/image/prepareThumbnail', () => ({
  prepareThumbnail: (...args: unknown[]) => prepare(...args),
}))

vi.mock('@/modules/dictation/content/adminActions', () => ({
  uploadTopicThumbnailAction: (...args: unknown[]) => uploadAction(...args),
}))

const { AdminTopicThumbnailFields } =
  await import('./AdminTopicThumbnailFields')

function dropOn(target: HTMLElement, file: File) {
  fireEvent.drop(target, {
    dataTransfer: { files: [file], types: ['Files'] },
  })
}

beforeEach(() => {
  uploadAction.mockReset()
  prepare.mockReset()
  prepare.mockImplementation(async (file: File) => file)
})

describe('AdminTopicThumbnailFields', () => {
  test('dropping an image uploads it and fills the hidden url', async () => {
    uploadAction.mockResolvedValue({
      ok: true,
      url: 'https://res.cloudinary.com/demo/image/upload/a.png',
    })
    const { container } = render(<AdminTopicThumbnailFields title="TED" />)

    await act(async () => {
      dropOn(
        screen.getByRole('button', { name: 'Upload thumbnail for TED' }),
        new File(['x'], 'a.png', { type: 'image/png' })
      )
    })

    expect(uploadAction).toHaveBeenCalledTimes(1)
    expect(
      (
        container.querySelector(
          'input[name="thumbnailUrl"]'
        ) as HTMLInputElement
      ).value
    ).toBe('https://res.cloudinary.com/demo/image/upload/a.png')
  })

  test('a dropped file that is not an image is refused', async () => {
    render(<AdminTopicThumbnailFields title="TED" />)

    await act(async () => {
      dropOn(
        screen.getByRole('button', { name: 'Upload thumbnail for TED' }),
        new File(['x'], 'a.txt', { type: 'text/plain' })
      )
    })

    expect(uploadAction).not.toHaveBeenCalled()
    expect(screen.getByText('Choose an image.')).toBeTruthy()
  })

  test('the square lights up while a file is dragged over it', () => {
    render(<AdminTopicThumbnailFields title="TED" />)
    const square = screen.getByRole('button', {
      name: 'Upload thumbnail for TED',
    })

    fireEvent.dragEnter(square, { dataTransfer: { types: ['Files'] } })
    expect(square.getAttribute('data-dragging')).toBe('true')

    fireEvent.dragLeave(square)
    expect(square.getAttribute('data-dragging')).toBeNull()
  })

  test('a big photo is cropped and compressed before it is sent', async () => {
    const small = new File(['s'], 'a.webp', { type: 'image/webp' })
    prepare.mockResolvedValue(small)
    uploadAction.mockResolvedValue({
      ok: true,
      url: 'https://res.cloudinary.com/demo/image/upload/a.webp',
    })
    render(<AdminTopicThumbnailFields title="TED" />)

    await act(async () => {
      dropOn(
        screen.getByRole('button', { name: 'Upload thumbnail for TED' }),
        new File([new Uint8Array(8_000_000)], 'big.jpg', {
          type: 'image/jpeg',
        })
      )
    })

    const sent = uploadAction.mock.calls[0][0] as FormData

    expect((sent.get('thumbnailFile') as File).name).toBe('a.webp')
  })

  test('an image the browser cannot read says so and sends nothing', async () => {
    prepare.mockRejectedValue(new Error('decode'))
    render(<AdminTopicThumbnailFields title="TED" />)

    await act(async () => {
      dropOn(
        screen.getByRole('button', { name: 'Upload thumbnail for TED' }),
        new File(['x'], 'a.png', { type: 'image/png' })
      )
    })

    expect(uploadAction).not.toHaveBeenCalled()
    expect(screen.getByText(/Could not read this image/)).toBeTruthy()
  })
})

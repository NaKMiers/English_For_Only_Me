import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

import { createSignature } from './cloudinaryConfig'
import { destroyCloudinaryAsset } from './destroyAsset'
import { createSignedUploadParams } from './uploadAudio'

const NOW = Date.UTC(2026, 11, 7, 10, 0, 0)
const TIMESTAMP = String(Math.floor(NOW / 1000))

beforeEach(() => {
  vi.stubEnv('CLOUDINARY_URL', 'cloudinary://key123:secret456@demo-cloud')
})

afterEach(() => {
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

describe('createSignedUploadParams', () => {
  test('keeps the IELTS audio upload exactly as before (eager mp3)', () => {
    const signed = createSignedUploadParams('audio', undefined, { now: NOW })
    const params = {
      eager: 'f_mp3',
      eager_async: 'false',
      folder: 'english-for-only-me/ielts/audio',
      timestamp: TIMESTAMP,
    }

    expect(signed).toEqual({
      apiKey: 'key123',
      cloudName: 'demo-cloud',
      resourceType: 'video',
      uploadUrl: 'https://api.cloudinary.com/v1_1/demo-cloud/video/upload',
      params: { ...params, signature: createSignature(params, 'secret456') },
    })
  })

  test('keeps the IELTS image upload exactly as before', () => {
    const signed = createSignedUploadParams('image', undefined, { now: NOW })

    expect(signed.resourceType).toBe('image')
    expect(signed.params).toEqual({
      folder: 'english-for-only-me/ielts/images',
      timestamp: TIMESTAMP,
      signature: createSignature(
        { folder: 'english-for-only-me/ielts/images', timestamp: TIMESTAMP },
        'secret456'
      ),
    })
  })

  test('signs a dictation audio upload into its folder without a transcode', () => {
    const signed = createSignedUploadParams(
      'audio',
      { folder: 'english-for-only-me/dictation/audio', eagerMp3: false },
      { now: NOW }
    )

    expect(signed.uploadUrl).toBe(
      'https://api.cloudinary.com/v1_1/demo-cloud/video/upload'
    )
    expect(signed.params).toEqual({
      folder: 'english-for-only-me/dictation/audio',
      timestamp: TIMESTAMP,
      signature: createSignature(
        { folder: 'english-for-only-me/dictation/audio', timestamp: TIMESTAMP },
        'secret456'
      ),
    })
  })
})

describe('destroyCloudinaryAsset', () => {
  function respond(body: unknown, status = 200) {
    return vi.fn<typeof fetch>(async () => Response.json(body, { status }))
  }

  test('posts a signed destroy and reports ok', async () => {
    const fetcher = respond({ result: 'ok' })

    await expect(
      destroyCloudinaryAsset(
        'english-for-only-me/dictation/audio/abc',
        'video',
        {
          fetcher,
          now: NOW,
        }
      )
    ).resolves.toBe(true)

    const [url, init] = fetcher.mock.calls[0]
    const form = init?.body as FormData

    expect(url).toBe('https://api.cloudinary.com/v1_1/demo-cloud/video/destroy')
    expect(form.get('public_id')).toBe(
      'english-for-only-me/dictation/audio/abc'
    )
    expect(form.get('api_key')).toBe('key123')
    expect(form.get('signature')).toBe(
      createSignature(
        {
          invalidate: 'true',
          public_id: 'english-for-only-me/dictation/audio/abc',
          timestamp: TIMESTAMP,
        },
        'secret456'
      )
    )
  })

  test('treats an already deleted file as done', async () => {
    await expect(
      destroyCloudinaryAsset('gone', 'video', {
        fetcher: respond({ result: 'not found' }),
      })
    ).resolves.toBe(true)
  })

  test('never throws when Cloudinary fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})

    await expect(
      destroyCloudinaryAsset('x', 'video', {
        fetcher: respond({ error: { message: 'nope' } }, 500),
      })
    ).resolves.toBe(false)
    await expect(
      destroyCloudinaryAsset('x', 'video', {
        fetcher: vi.fn<typeof fetch>(async () => {
          throw new Error('offline')
        }),
      })
    ).resolves.toBe(false)
  })

  test('never throws when Cloudinary is not configured', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.stubEnv('CLOUDINARY_URL', '')

    await expect(
      destroyCloudinaryAsset('x', 'video', { fetcher: respond({}) })
    ).resolves.toBe(false)
  })
})

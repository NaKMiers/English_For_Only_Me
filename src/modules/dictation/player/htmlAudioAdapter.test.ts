import { describe, expect, test, vi } from 'vitest'

import { bindHtmlAudioEvents, createHtmlAudioAdapter } from './htmlAudioAdapter'

function fakeAudio() {
  const audio = document.createElement('audio')
  let currentTime = 0
  let playbackRate = 1

  Object.defineProperty(audio, 'currentTime', {
    configurable: true,
    get: () => currentTime,
    set: (value: number) => {
      currentTime = value
    },
  })
  Object.defineProperty(audio, 'playbackRate', {
    configurable: true,
    get: () => playbackRate,
    set: (value: number) => {
      playbackRate = value
    },
  })

  const play = vi.fn(() => Promise.resolve())
  const pause = vi.fn()

  audio.play = play
  audio.pause = pause

  return { audio, pause, play }
}

describe('createHtmlAudioAdapter', () => {
  test('drives the element like the YouTube player', () => {
    const { audio, pause, play } = fakeAudio()
    const adapter = createHtmlAudioAdapter(audio)

    adapter.seekTo(12.5, true)
    expect(adapter.getCurrentTime()).toBe(12.5)

    adapter.seekTo(-3, true)
    expect(audio.currentTime).toBe(0)

    adapter.setPlaybackRate?.(0.75)
    expect(audio.playbackRate).toBe(0.75)

    adapter.playVideo()
    expect(play).toHaveBeenCalledTimes(1)

    adapter.pauseVideo()
    expect(pause).toHaveBeenCalledTimes(1)
    expect(adapter.primesPausedSeek).toBe(false)
  })

  test('swallows a refused play() so nothing goes unhandled', async () => {
    const { audio } = fakeAudio()
    const refused = Promise.reject(new Error('NotAllowedError'))

    audio.play = vi.fn(() => refused)

    expect(() => createHtmlAudioAdapter(audio).playVideo()).not.toThrow()
    await expect(refused.catch(() => 'handled')).resolves.toBe('handled')
  })
})

describe('bindHtmlAudioEvents', () => {
  test('maps media events to the hook callbacks, and unbinds', () => {
    const { audio } = fakeAudio()
    const handlers = {
      markBuffering: vi.fn(),
      markError: vi.fn(),
      markPaused: vi.fn(),
      markPlaying: vi.fn(),
      markReady: vi.fn(),
      onTimeUpdate: vi.fn(),
    }
    const unbind = bindHtmlAudioEvents(audio, handlers)

    audio.currentTime = 2.25
    for (const type of [
      'playing',
      'pause',
      'ended',
      'waiting',
      'error',
      'loadedmetadata',
      'timeupdate',
    ])
      audio.dispatchEvent(new Event(type))

    expect(handlers.markPlaying).toHaveBeenCalledTimes(1)
    expect(handlers.markPaused).toHaveBeenCalledTimes(2)
    expect(handlers.markBuffering).toHaveBeenCalledTimes(1)
    expect(handlers.markError).toHaveBeenCalledTimes(1)
    expect(handlers.markReady).toHaveBeenCalledTimes(1)
    expect(handlers.onTimeUpdate).toHaveBeenCalledWith(2250)

    unbind()
    audio.dispatchEvent(new Event('playing'))

    expect(handlers.markPlaying).toHaveBeenCalledTimes(1)
  })
})

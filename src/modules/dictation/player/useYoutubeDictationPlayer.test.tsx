import { act, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, test, vi } from 'vitest'

import { setupDom } from '@/test/setupDom'

import {
  getReplayWindow,
  getYoutubeReplayMessage,
  useYoutubeDictationPlayer,
  type YoutubeDictationPlayerAdapter,
} from './useYoutubeDictationPlayer'

setupDom()

afterEach(() => {
  vi.useRealTimers()
})

describe('YouTube dictation player hook', () => {
  test('reports missing timing without trying to replay', () => {
    expect(getReplayWindow({ endMs: null, startMs: null })).toBeNull()
    expect(
      getYoutubeReplayMessage({
        hasPlayer: true,
        replayWindow: null,
        status: 'missingTiming',
      })
    ).toContain('no timestamps')
  })

  test('handles ready, buffering, error, and timestamp replay', () => {
    vi.useFakeTimers()

    let currentTime = 1
    const player: YoutubeDictationPlayerAdapter = {
      getCurrentTime: vi.fn(() => currentTime),
      pauseVideo: vi.fn(),
      playVideo: vi.fn(),
      seekTo: vi.fn(),
      setPlaybackRate: vi.fn(),
    }
    const { result } = renderHook(() =>
      useYoutubeDictationPlayer({
        playbackSpeed: 1.25,
        timing: {
          endMs: 2500,
          startMs: 1000,
        },
      })
    )

    act(() => result.current.attachPlayer(player))

    expect(result.current.status).toBe('ready')
    expect(result.current.canReplay).toBe(true)

    act(() => result.current.markBuffering())

    expect(result.current.status).toBe('buffering')

    act(() => result.current.replay())

    expect(player.seekTo).toHaveBeenCalledWith(1, true)
    expect(player.setPlaybackRate).toHaveBeenCalledWith(1.25)
    expect(player.playVideo).toHaveBeenCalled()
    expect(result.current.status).toBe('playing')

    currentTime = 3

    act(() => {
      vi.advanceTimersByTime(150)
    })

    expect(player.pauseVideo).toHaveBeenCalled()
    expect(result.current.status).toBe('ready')

    act(() => result.current.markError())

    expect(result.current.status).toBe('error')
    expect(result.current.message).toContain('trouble loading')
  })

  test('seekToMs preserves the play/pause state passed by the caller', () => {
    const player: YoutubeDictationPlayerAdapter = {
      getCurrentTime: vi.fn(() => 0),
      pauseVideo: vi.fn(),
      playVideo: vi.fn(),
      seekTo: vi.fn(),
      setPlaybackRate: vi.fn(),
    }
    const { result } = renderHook(() =>
      useYoutubeDictationPlayer({
        playbackSpeed: 1,
        timing: { endMs: 5000, startMs: 1000 },
      })
    )

    act(() => result.current.attachPlayer(player))

    // Seeking while playing keeps the video playing from the new position.
    act(() => result.current.seekToMs(39000, { play: true }))

    expect(player.seekTo).toHaveBeenLastCalledWith(39, true)
    expect(player.playVideo).toHaveBeenCalledTimes(1)
    expect(result.current.status).toBe('playing')

    // Seeking while paused moves the playhead but stays paused.
    act(() => result.current.seekToMs(28000, { play: false }))

    expect(player.seekTo).toHaveBeenLastCalledWith(28, true)
    expect(player.pauseVideo).toHaveBeenCalledTimes(1)
    expect(result.current.status).toBe('ready')
  })

  test('paused seek before first playback primes YouTube before pausing', () => {
    const player: YoutubeDictationPlayerAdapter = {
      getCurrentTime: vi.fn(() => 0),
      pauseVideo: vi.fn(),
      playVideo: vi.fn(),
      seekTo: vi.fn(),
      setPlaybackRate: vi.fn(),
    }
    const { result } = renderHook(() =>
      useYoutubeDictationPlayer({
        playbackSpeed: 1,
        timing: { endMs: 5000, startMs: 1000 },
      })
    )

    act(() => result.current.attachPlayer(player))
    act(() => result.current.seekToMs(28000, { play: false }))

    expect(player.seekTo).toHaveBeenLastCalledWith(28, true)
    expect(player.playVideo).toHaveBeenCalledTimes(1)
    expect(player.pauseVideo).not.toHaveBeenCalled()
    expect(result.current.status).toBe('buffering')

    act(() => result.current.markPlaying())

    expect(player.pauseVideo).toHaveBeenCalledTimes(1)
    expect(result.current.status).toBe('ready')
  })

  test('first paused seek keeps priming when the active timing changes', () => {
    const player: YoutubeDictationPlayerAdapter = {
      getCurrentTime: vi.fn(() => 0),
      pauseVideo: vi.fn(),
      playVideo: vi.fn(),
      seekTo: vi.fn(),
      setPlaybackRate: vi.fn(),
    }
    const { rerender, result } = renderHook(
      ({ endMs, startMs }: { endMs: number; startMs: number }) =>
        useYoutubeDictationPlayer({
          playbackSpeed: 1,
          timing: { endMs, startMs },
        }),
      {
        initialProps: { endMs: 5000, startMs: 1000 },
      }
    )

    act(() => result.current.attachPlayer(player))
    act(() => result.current.seekToMs(28000, { play: false }))
    rerender({ endMs: 31000, startMs: 28000 })

    expect(player.playVideo).toHaveBeenCalledTimes(1)
    expect(player.pauseVideo).not.toHaveBeenCalled()

    act(() => result.current.markPlaying())

    expect(player.pauseVideo).toHaveBeenCalledTimes(1)
    expect(result.current.status).toBe('ready')
  })

  test('paused seek on an audio adapter never plays (no blip)', () => {
    const player: YoutubeDictationPlayerAdapter = {
      getCurrentTime: vi.fn(() => 0),
      pauseVideo: vi.fn(),
      playVideo: vi.fn(),
      primesPausedSeek: false,
      seekTo: vi.fn(),
      setPlaybackRate: vi.fn(),
    }
    const { result } = renderHook(() =>
      useYoutubeDictationPlayer({
        playbackSpeed: 1,
        timing: { endMs: 5000, startMs: 1000 },
      })
    )

    act(() => result.current.attachPlayer(player))
    act(() => result.current.seekToMs(28000, { play: false }))

    expect(player.seekTo).toHaveBeenLastCalledWith(28, true)
    expect(player.playVideo).not.toHaveBeenCalled()
    expect(player.pauseVideo).toHaveBeenCalled()
    expect(result.current.status).toBe('ready')
  })

  test('an error cancels the pending window stop (it stays an error)', () => {
    vi.useFakeTimers()

    const player: YoutubeDictationPlayerAdapter = {
      getCurrentTime: vi.fn(() => 0),
      pauseVideo: vi.fn(),
      playVideo: vi.fn(),
      seekTo: vi.fn(),
    }
    const { result } = renderHook(() =>
      useYoutubeDictationPlayer({
        playbackSpeed: 1,
        timing: { endMs: 2000, startMs: 1000 },
      })
    )

    act(() => result.current.attachPlayer(player))
    act(() => result.current.replay())
    act(() => result.current.markError())
    act(() => {
      vi.advanceTimersByTime(5000)
    })

    expect(result.current.status).toBe('error')
  })

  test('a window past the end of the media stops at the real end', () => {
    vi.useFakeTimers()

    let currentTime = 9.96
    const player: YoutubeDictationPlayerAdapter = {
      getCurrentTime: vi.fn(() => currentTime),
      getDuration: () => 10,
      pauseVideo: vi.fn(),
      playVideo: vi.fn(),
      seekTo: vi.fn((seconds: number) => {
        currentTime = seconds
      }),
    }
    const { result } = renderHook(() =>
      useYoutubeDictationPlayer({
        playbackSpeed: 1,
        timing: { endMs: 12000, startMs: 9000 },
      })
    )

    act(() => result.current.attachPlayer(player))
    act(() => result.current.playSegment(9000, 12000, { loop: true }))

    currentTime = 9.96
    act(() => {
      vi.advanceTimersByTime(130)
    })

    // Looped back to the start instead of waiting for 12 s forever.
    expect(player.seekTo).toHaveBeenLastCalledWith(9, true)
  })
})

import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

import type { PlayerController } from '@/modules/dictation/player/playerController'

import {
  DictationAudioPlayer,
  findSegmentAtMs,
  formatClock,
} from './DictationAudioPlayer'

const SEGMENTS = [
  { id: 's1', startMs: 0, endMs: 2000 },
  { id: 's2', startMs: 2000, endMs: 5000 },
  { id: 's3', startMs: 6000, endMs: 10000 },
]

let play: ReturnType<typeof stubPlay>
let pause: ReturnType<typeof stubPause>

function stubPlay() {
  return vi
    .spyOn(HTMLMediaElement.prototype, 'play')
    .mockImplementation(() => Promise.resolve())
}

function stubPause() {
  return vi
    .spyOn(HTMLMediaElement.prototype, 'pause')
    .mockImplementation(() => {})
}

beforeEach(() => {
  play = stubPlay()
  pause = stubPause()
})

afterEach(() => vi.restoreAllMocks())

function renderPlayer(
  overrides: Partial<Parameters<typeof DictationAudioPlayer>[0]> = {}
) {
  let controller: PlayerController | null = null
  const onSeekSegment = vi.fn()
  const view = render(
    <DictationAudioPlayer
      audioUrl="https://res.cloudinary.com/demo/video/upload/a.mp3"
      currentIndex={1}
      durationMs={10000}
      onControllerChange={next => {
        controller = next
      }}
      onSeekSegment={onSeekSegment}
      playbackSpeed={1}
      segments={SEGMENTS}
      timing={{ startMs: 2000, endMs: 5000 }}
      title="The lost key"
      {...overrides}
    />
  )
  const audio = view.container.querySelector('audio') as HTMLAudioElement

  return { audio, controller: () => controller, onSeekSegment, view }
}

describe('rail helpers', () => {
  test('finds the sentence under a time, else the nearest start', () => {
    expect(findSegmentAtMs(SEGMENTS, 2500)).toBe(1)
    // In the gap between s2 and s3: s3 starts nearest.
    expect(findSegmentAtMs(SEGMENTS, 5800)).toBe(2)
    expect(findSegmentAtMs([], 100)).toBe(-1)
  })

  test('formats the clock', () => {
    expect(formatClock(0)).toBe('0:00')
    expect(formatClock(65_400)).toBe('1:05')
    expect(formatClock(-10)).toBe('0:00')
  })
})

describe('DictationAudioPlayer', () => {
  test('loads only metadata and reports a ready controller', () => {
    const { audio, controller } = renderPlayer()

    expect(audio.getAttribute('preload')).toBe('metadata')
    expect(controller()?.status).toBe('ready')
    expect(controller()?.canReplay).toBe(true)
  })

  test('draws one plain rail, with no block per sentence', () => {
    const { view } = renderPlayer()

    expect(view.container.querySelector('[data-rail-block]')).toBeNull()
    expect(view.container.querySelectorAll('[data-rail-played]')).toHaveLength(
      1
    )
    expect(screen.getByRole('button', { name: /Sentence 2 of 3/ })).toBeTruthy()
  })

  test('replay plays the current sentence window', () => {
    const { audio, controller } = renderPlayer()

    act(() => controller()?.replay())

    expect(audio.currentTime).toBe(2)
    expect(play).toHaveBeenCalled()
  })

  test('play starts at the sentence being typed, then pause stops', () => {
    const { audio } = renderPlayer()

    fireEvent.click(screen.getByRole('button', { name: 'Play' }))

    expect(audio.currentTime).toBe(2)
    expect(play).toHaveBeenCalledTimes(1)

    act(() => {
      audio.dispatchEvent(new Event('playing'))
    })
    fireEvent.click(screen.getByRole('button', { name: 'Pause' }))

    expect(pause).toHaveBeenCalled()
  })

  test('Pause on the bar tells the shell (it ends a caption loop)', () => {
    const onPause = vi.fn()
    const { audio } = renderPlayer({ onPause })

    fireEvent.click(screen.getByRole('button', { name: 'Play' }))
    act(() => {
      audio.dispatchEvent(new Event('playing'))
    })
    fireEvent.click(screen.getByRole('button', { name: 'Pause' }))

    expect(onPause).toHaveBeenCalledTimes(1)
  })

  test('marks the bar so Enter presses its controls, not Check', () => {
    const { view } = renderPlayer()

    expect(
      view.container.querySelector('[data-audio-player][data-native-enter]')
    ).not.toBeNull()
  })

  test('a click on the rail asks for the sentence under it', () => {
    const { onSeekSegment } = renderPlayer()
    const rail = screen.getByRole('button', { name: /Sentence 2 of 3/ })

    vi.spyOn(rail, 'getBoundingClientRect').mockReturnValue({
      bottom: 0,
      height: 44,
      left: 100,
      right: 300,
      top: 0,
      width: 200,
      x: 100,
      y: 0,
      toJSON: () => ({}),
    })
    // 70% of 10 s = 7 s, inside s3.
    fireEvent.click(rail, { clientX: 240, detail: 1 })

    expect(onSeekSegment).toHaveBeenCalledWith(2)
  })

  test('Enter on the rail asks for the current sentence', () => {
    const { onSeekSegment } = renderPlayer()
    const rail = screen.getByRole('button', { name: /Sentence 2 of 3/ })

    fireEvent.click(rail, { detail: 0 })

    expect(onSeekSegment).toHaveBeenCalledWith(1)
  })

  test('without a seek handler the rail is a picture, not a dead button', () => {
    renderPlayer({ onSeekSegment: undefined })

    expect(screen.queryByRole('button', { name: /Sentence 2 of 3/ })).toBeNull()
    expect(screen.getByRole('img', { name: /Sentence 2 of 3/ })).toBeTruthy()
  })

  test('Play at the end of the file starts at the sentence again', () => {
    const { audio } = renderPlayer()

    act(() => {
      audio.currentTime = 10
      audio.dispatchEvent(new Event('timeupdate'))
    })
    fireEvent.click(screen.getByRole('button', { name: 'Play' }))

    expect(audio.currentTime).toBe(2)
  })

  test('a refused play() brings the Play button back', async () => {
    play.mockImplementation(() => Promise.reject(new Error('NotAllowed')))
    const { controller } = renderPlayer()

    await act(async () => {
      controller()?.replay()
      await Promise.resolve()
    })

    expect(screen.getByRole('button', { name: 'Play' })).toBeTruthy()
  })

  test('a load error stays visible on the next sentence', () => {
    const { audio, view } = renderPlayer()

    Object.defineProperty(audio, 'error', {
      configurable: true,
      value: { code: 4 },
    })
    act(() => {
      audio.dispatchEvent(new Event('error'))
    })
    view.rerender(
      <DictationAudioPlayer
        audioUrl="https://res.cloudinary.com/demo/video/upload/a.mp3"
        currentIndex={2}
        durationMs={10000}
        playbackSpeed={1}
        segments={SEGMENTS}
        timing={{ startMs: 6000, endMs: 10000 }}
        title="The lost key"
      />
    )

    expect(screen.getByRole('alert')).toBeTruthy()
  })

  test('a file that fails to load says so and disables play', () => {
    const { audio } = renderPlayer()

    act(() => {
      audio.dispatchEvent(new Event('error'))
    })

    expect(screen.getByRole('alert').textContent).toMatch(/could not load/)
    expect(
      (screen.getByRole('button', { name: 'Play' }) as HTMLButtonElement)
        .disabled
    ).toBe(true)
  })
})

import type { DictationMediaAdapter } from './useYoutubeDictationPlayer'

/**
 * Wrap an `<audio>` element in the adapter shape the dictation player hook
 * drives. `play()` returns a promise the browser may reject (autoplay rules,
 * a source that failed). A refusal fires no media event, so it is reported
 * through `onPlayRejected`, never left unhandled.
 */
export function createHtmlAudioAdapter(
  audio: HTMLAudioElement,
  { onPlayRejected }: { onPlayRejected?: () => void } = {}
): DictationMediaAdapter {
  return {
    getCurrentTime: () => audio.currentTime,
    getDuration: () => audio.duration,
    pauseVideo: () => audio.pause(),
    playVideo: () => {
      const played = audio.play() as Promise<void> | undefined

      played?.catch(() => onPlayRejected?.())
    },
    primesPausedSeek: false,
    seekTo: seconds => {
      audio.currentTime = Math.max(0, seconds)
    },
    setPlaybackRate: speed => {
      audio.playbackRate = speed
    },
  }
}

export interface HtmlAudioEventHandlers {
  markBuffering: () => void
  markError: () => void
  markPaused: () => void
  markPlaying: () => void
  markReady: () => void
  onTimeUpdate?: (timeMs: number) => void
}

/**
 * Map the element's media events to the hook's status callbacks (the same
 * ones the YouTube `onStateChange` feeds). Returns the cleanup.
 *
 *   playing ─▶ markPlaying      pause / ended ─▶ markPaused
 *   waiting ─▶ markBuffering    error ─▶ markError
 *   loadedmetadata ─▶ markReady timeupdate / seeked ─▶ onTimeUpdate(ms)
 */
export function bindHtmlAudioEvents(
  audio: HTMLAudioElement,
  handlers: HtmlAudioEventHandlers
) {
  const reportTime = () => handlers.onTimeUpdate?.(audio.currentTime * 1000)
  const listeners: [string, () => void][] = [
    ['playing', handlers.markPlaying],
    ['pause', handlers.markPaused],
    ['ended', handlers.markPaused],
    ['waiting', handlers.markBuffering],
    ['error', handlers.markError],
    ['loadedmetadata', handlers.markReady],
    ['timeupdate', reportTime],
    ['seeked', reportTime],
  ]

  for (const [type, listener] of listeners)
    audio.addEventListener(type, listener)

  return () => {
    for (const [type, listener] of listeners)
      audio.removeEventListener(type, listener)
  }
}

import type { YoutubePlayerStatus } from './useYoutubeDictationPlayer'

/**
 * What a practice player (YouTube or audio) hands the practice shell through
 * `onControllerChange`. One contract, so the shell never asks which it got.
 */
export interface PlayerController {
  canReplay: boolean
  getCurrentTimeMs: () => number | null
  message: string
  pause: () => void
  playFromMs: (startMs: number) => void
  playSegment: (
    startMs: number,
    endMs: number,
    options?: { loop?: boolean }
  ) => void
  replay: () => void
  seekToMs: (startMs: number, options: { play: boolean }) => void
  status: YoutubePlayerStatus
}

export type PlayerCommands = Pick<
  PlayerController,
  'pause' | 'playFromMs' | 'playSegment' | 'replay' | 'seekToMs'
>

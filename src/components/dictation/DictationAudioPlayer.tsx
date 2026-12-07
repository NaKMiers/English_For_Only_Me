'use client'

import { CircleAlert, Pause, Play } from 'lucide-react'
import {
  type MouseEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'

import { IconButton } from '@/components/ui/IconButton'
import { useMessages } from '@/i18n/client'
import { format } from '@/i18n/format'
import { cn } from '@/lib/utils'
import {
  bindHtmlAudioEvents,
  createHtmlAudioAdapter,
} from '@/modules/dictation/player/htmlAudioAdapter'
import type { PlayerController } from '@/modules/dictation/player/playerController'
import {
  type SegmentTiming,
  useYoutubeDictationPlayer,
} from '@/modules/dictation/player/useYoutubeDictationPlayer'

export interface AudioRailSegment {
  endMs: number | null
  id: string
  startMs: number | null
}

interface Props {
  audioUrl: string
  className?: string
  /** 0-based index of the sentence being practised. */
  currentIndex: number
  /** Sentences the rail fills in as behind the learner in this run. */
  doneIds: ReadonlySet<string>
  /** Stored length, used until the file's own metadata arrives. */
  durationMs: number | null
  onControllerChange?: (controller: PlayerController) => void
  /** The learner pressed Pause on the bar (the shell ends a caption loop). */
  onPause?: () => void
  /** A click on the rail asks for that sentence. */
  onSeekSegment?: (index: number) => void
  playbackSpeed: number
  segments: AudioRailSegment[]
  timing: SegmentTiming
  title: string
}

export interface RailBlock {
  done: boolean
  id: string
  index: number
  /** Percent of the rail, 0-100. */
  left: number
  width: number
}

/**
 * One block per sentence, placed by its time window so the rail reads like
 * the recording itself. A sentence without timing gets no block (the timing
 * gate keeps audio lessons timed, so this is only a guard).
 */
export function buildRailBlocks(
  segments: AudioRailSegment[],
  totalMs: number,
  doneIds: ReadonlySet<string>
): RailBlock[] {
  if (totalMs <= 0) return []

  return segments.flatMap((segment, index) => {
    if (segment.startMs === null || segment.endMs === null) return []

    const start = Math.min(Math.max(segment.startMs, 0), totalMs)
    const end = Math.min(Math.max(segment.endMs, start), totalMs)

    return [
      {
        done: doneIds.has(segment.id),
        id: segment.id,
        index,
        left: (start / totalMs) * 100,
        width: ((end - start) / totalMs) * 100,
      },
    ]
  })
}

/** The sentence under a point of the rail: the one containing it, else the nearest start. */
export function findSegmentAtMs(segments: AudioRailSegment[], timeMs: number) {
  let nearestIndex = -1
  let nearestDistance = Number.POSITIVE_INFINITY

  for (const [index, segment] of segments.entries()) {
    if (segment.startMs === null || segment.endMs === null) continue
    if (timeMs >= segment.startMs && timeMs < segment.endMs) return index

    const distance = Math.abs(segment.startMs - timeMs)

    if (distance < nearestDistance) {
      nearestDistance = distance
      nearestIndex = index
    }
  }

  return nearestIndex
}

/** Within this of the end, Play starts over instead of replaying silence. */
const END_SLACK_MS = 250

export function formatClock(ms: number) {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000))
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = totalSeconds % 60

  return `${minutes}:${String(seconds).padStart(2, '0')}`
}

/**
 * The audio lesson's player: one slim row in place of the video frame.
 * Play/pause, a rail with a block per sentence (finished ones filled, the one
 * being typed in the strong colour, a playhead on top), and the clock.
 *
 * Seeing every finished sentence fill in, and how little of the rail is left,
 * is the point: progress you can feel, on the one element the learner keeps
 * looking at. The `<audio>` element loads only metadata until the first play.
 */
export function DictationAudioPlayer({
  audioUrl,
  className,
  currentIndex,
  doneIds,
  durationMs,
  onControllerChange,
  onPause,
  onSeekSegment,
  playbackSpeed,
  segments,
  timing,
  title,
}: Props) {
  const text = useMessages().dictation.audioPlayer
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const [timeMs, setTimeMs] = useState(0)
  const [metadataMs, setMetadataMs] = useState<number | null>(null)
  const {
    attachPlayer,
    canReplay,
    getCurrentTimeMs,
    markBuffering,
    markError,
    markPaused,
    markPlaying,
    markReady,
    message,
    pause,
    playFromMs,
    playSegment,
    replay,
    seekToMs,
    status,
  } = useYoutubeDictationPlayer({ playbackSpeed, timing })
  // Element events are bound once; they call the latest hook callbacks.
  const handlersRef = useRef({
    markBuffering,
    markError,
    markPaused,
    markPlaying,
    markReady,
  })

  useEffect(() => {
    handlersRef.current = {
      markBuffering,
      markError,
      markPaused,
      markPlaying,
      markReady,
    }
  }, [markBuffering, markError, markPaused, markPlaying, markReady])

  // `attachPlayer` changes with each sentence's replay window, and attaching
  // again is what keeps the hook's ready / missing-timing status right. It
  // resets the status to ready, so a file that already failed is marked again
  // (or the error line would vanish on the next sentence).
  useEffect(() => {
    const audio = audioRef.current

    if (!audio) return

    attachPlayer(
      createHtmlAudioAdapter(audio, {
        // A refused play() fires no pause or error event: report it here, or
        // the bar would show Pause over silence.
        onPlayRejected: () =>
          audio.error
            ? handlersRef.current.markError()
            : handlersRef.current.markPaused(),
      })
    )

    if (audio.error) handlersRef.current.markError()
  }, [attachPlayer])

  // Element events: bound once per file, calling the latest hook callbacks.
  useEffect(() => {
    const audio = audioRef.current

    if (!audio) return

    const markReady = () => {
      if (Number.isFinite(audio.duration) && audio.duration > 0)
        setMetadataMs(audio.duration * 1000)
      handlersRef.current.markReady()
    }
    const unbind = bindHtmlAudioEvents(audio, {
      markBuffering: () => handlersRef.current.markBuffering(),
      markError: () => handlersRef.current.markError(),
      markPaused: () => handlersRef.current.markPaused(),
      markPlaying: () => handlersRef.current.markPlaying(),
      markReady,
      onTimeUpdate: setTimeMs,
    })

    // The element is in the server HTML, so its metadata (or its failure) can
    // arrive before this effect binds: catch up on what already happened.
    if (audio.error) handlersRef.current.markError()
    else if (audio.readyState >= HTMLMediaElement.HAVE_METADATA) markReady()

    return () => {
      unbind()
      audio.pause()
    }
  }, [audioUrl])

  useEffect(() => {
    onControllerChange?.({
      canReplay,
      getCurrentTimeMs,
      message,
      pause,
      playFromMs,
      playSegment,
      replay,
      seekToMs,
      status,
    })
  }, [
    canReplay,
    getCurrentTimeMs,
    message,
    onControllerChange,
    pause,
    playFromMs,
    playSegment,
    replay,
    seekToMs,
    status,
  ])

  const totalMs = metadataMs ?? durationMs ?? 0
  const blocks = useMemo(
    () => buildRailBlocks(segments, totalMs, doneIds),
    [doneIds, segments, totalMs]
  )
  const isPlaying = status === 'playing' || status === 'buffering'
  const isError = status === 'error'
  const playheadPercent =
    totalMs > 0 ? Math.min(100, (timeMs / totalMs) * 100) : 0

  const togglePlay = useCallback(() => {
    if (isPlaying) {
      pause()
      onPause?.()
      return
    }

    // Play goes on from the playhead. Before the first play, or once the file
    // has played to its end, it starts at the sentence being typed instead.
    const atEnd = totalMs > 0 && timeMs >= totalMs - END_SLACK_MS
    const startMs =
      timeMs > 0 && !atEnd
        ? timeMs
        : (timing.startMs ?? getCurrentTimeMs() ?? 0)

    playFromMs(startMs)
  }, [
    getCurrentTimeMs,
    isPlaying,
    onPause,
    pause,
    playFromMs,
    timeMs,
    timing.startMs,
    totalMs,
  ])

  const handleRailClick = useCallback(
    (event: MouseEvent<HTMLButtonElement>) => {
      if (!onSeekSegment || totalMs <= 0) return

      // Keyboard activation has no pointer position: Enter asks for the
      // current sentence (the shell replays it) instead of guessing a spot.
      if (event.detail === 0) {
        onSeekSegment(currentIndex)
        return
      }

      const rect = event.currentTarget.getBoundingClientRect()

      if (rect.width <= 0) return

      const ratio = Math.min(
        Math.max((event.clientX - rect.left) / rect.width, 0),
        1
      )
      const index = findSegmentAtMs(segments, ratio * totalMs)

      if (index >= 0) onSeekSegment(index)
    },
    [currentIndex, onSeekSegment, segments, totalMs]
  )

  const railDoneLabel = format(text.railPosition, {
    current: Math.min(currentIndex + 1, segments.length),
    total: segments.length,
  })
  const railLabel = `${railDoneLabel} ${text.railHint}`
  const railTrack = (
    <>
      <span className="bg-tint rounded-tag relative block h-2.5 w-full overflow-hidden">
        {blocks.map(block => (
          <span
            key={block.id}
            data-rail-block={
              block.index === currentIndex
                ? 'current'
                : block.done
                  ? 'done'
                  : 'todo'
            }
            className={cn(
              'border-surface absolute inset-y-0 border-r',
              block.index === currentIndex
                ? 'bg-cta'
                : block.done
                  ? 'bg-accent-blue'
                  : 'bg-line'
            )}
            style={{ left: `${block.left}%`, width: `${block.width}%` }}
          />
        ))}
      </span>
      <span
        aria-hidden="true"
        className="bg-ink-soft ring-surface pointer-events-none absolute top-1/2 size-3 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 transition-transform group-hover:scale-125"
        style={{ left: `${playheadPercent}%` }}
      />
    </>
  )

  return (
    <section
      aria-label={format(text.label, { title })}
      className={cn(
        'border-line bg-surface rounded-panel flex min-w-0 items-center gap-2 border p-1.5',
        className
      )}
      data-audio-player=""
      // Enter here presses the focused control, not the dictation Check.
      data-native-enter=""
    >
      {/* No native controls: the row below is the whole interface, and the
          element only fetches metadata until the learner plays. */}
      <audio
        ref={audioRef}
        preload="metadata"
        src={audioUrl}
        className="hidden"
      />

      <IconButton
        label={isPlaying ? text.pause : text.play}
        onClick={togglePlay}
        disabled={isError}
        className="bg-pastel-sky text-accent-blue border-transparent"
      >
        {isPlaying ? (
          <Pause
            aria-hidden="true"
            className="size-4"
          />
        ) : (
          <Play
            aria-hidden="true"
            className="size-4"
          />
        )}
      </IconButton>

      {isError ? (
        <p
          role="alert"
          className="text-danger flex min-w-0 flex-1 items-center gap-1.5 text-sm"
        >
          <CircleAlert
            aria-hidden="true"
            className="size-4 shrink-0"
          />
          <span className="min-w-0 truncate">{text.loadError}</span>
        </p>
      ) : onSeekSegment ? (
        // One real button over the whole rail (44px tall hit area around a
        // thin track); where it is clicked picks the sentence.
        <button
          type="button"
          aria-label={railLabel}
          onClick={handleRailClick}
          className="group hover-pop soft-press rounded-control focus-visible:ring-brand/35 relative flex min-h-11 min-w-0 flex-1 cursor-pointer items-center outline-none focus-visible:ring-2"
        >
          {railTrack}
        </button>
      ) : (
        // Nothing to jump to (review is one sentence): a picture, not a
        // control, so there is no dead button.
        <div
          role="img"
          aria-label={railDoneLabel}
          className="relative flex min-h-11 min-w-0 flex-1 items-center"
        >
          {railTrack}
        </div>
      )}

      <span className="text-ink-soft shrink-0 pr-1.5 text-xs tabular-nums">
        {formatClock(timeMs)}
        <span className="max-sm:hidden"> / {formatClock(totalMs)}</span>
      </span>
    </section>
  )
}

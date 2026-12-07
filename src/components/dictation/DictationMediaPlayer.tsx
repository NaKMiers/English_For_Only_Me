'use client'

import {
  type AudioRailSegment,
  DictationAudioPlayer,
} from '@/components/dictation/DictationAudioPlayer'
import { DictationYoutubePlayer } from '@/components/dictation/DictationYoutubePlayer'
import { getDictationMediaKind } from '@/modules/dictation/mediaKind'
import type { PlayerController } from '@/modules/dictation/player/playerController'
import type { SegmentTiming } from '@/modules/dictation/player/useYoutubeDictationPlayer'
import type { VideoSize } from '@/modules/dictation/preferences/dictationPreferences'
import type { DictationVideoApiRecord } from '@/modules/dictation/types'

export type MediaPlayerVideo = Pick<
  DictationVideoApiRecord,
  'audioUrl' | 'durationSeconds' | 'sourceType' | 'title' | 'youtubeVideoId'
>

interface Props {
  className?: string
  /** Audio only: the sentence being typed, for the rail. */
  currentIndex: number
  /** Audio only: finished sentences, filled on the rail. */
  doneIds: ReadonlySet<string>
  /** YouTube only: the frame is covered but stays mounted. */
  hidden: boolean
  onControllerChange: (controller: PlayerController) => void
  onHiddenChange: (hidden: boolean) => void
  /** Audio only: the learner pressed Pause on the bar. */
  onPause?: () => void
  /** Audio only: a click on the rail picks that sentence; omit to make the rail a picture. */
  onSeekSegment?: (index: number) => void
  /** YouTube only: show the size picker under the frame (admin preview). */
  onVideoSizeChange?: (size: VideoSize) => void
  playbackSpeed: number
  segments: AudioRailSegment[]
  timing: SegmentTiming
  video: MediaPlayerVideo
  videoSize: VideoSize
}

/**
 * Picks the player for a lesson. Both hand the practice shell the same
 * `PlayerController`, so nothing above this line asks how the lesson plays.
 */
export function DictationMediaPlayer({
  className,
  currentIndex,
  doneIds,
  hidden,
  onControllerChange,
  onHiddenChange,
  onPause,
  onSeekSegment,
  onVideoSizeChange,
  playbackSpeed,
  segments,
  timing,
  video,
  videoSize,
}: Props) {
  if (getDictationMediaKind(video) === 'audio' && video.audioUrl)
    return (
      <DictationAudioPlayer
        // A replaced file is a new player: clock, length and status restart.
        key={video.audioUrl}
        audioUrl={video.audioUrl}
        className={className}
        currentIndex={currentIndex}
        doneIds={doneIds}
        durationMs={video.durationSeconds ? video.durationSeconds * 1000 : null}
        onControllerChange={onControllerChange}
        onPause={onPause}
        onSeekSegment={onSeekSegment}
        playbackSpeed={playbackSpeed}
        segments={segments}
        timing={timing}
        title={video.title}
      />
    )

  return (
    <DictationYoutubePlayer
      className={className}
      hidden={hidden}
      onControllerChange={onControllerChange}
      onHiddenChange={onHiddenChange}
      onVideoSizeChange={onVideoSizeChange}
      playbackSpeed={playbackSpeed}
      timing={timing}
      title={video.title}
      videoSize={videoSize}
      youtubeVideoId={video.youtubeVideoId}
    />
  )
}

import { render } from '@testing-library/react'
import { beforeEach, describe, expect, test, vi } from 'vitest'

import { DictationMediaPlayer } from './DictationMediaPlayer'

beforeEach(() => {
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {})
})

function renderMedia(
  video: Parameters<typeof DictationMediaPlayer>[0]['video']
) {
  return render(
    <DictationMediaPlayer
      currentIndex={0}
      doneIds={new Set()}
      hidden={false}
      onControllerChange={() => {}}
      onHiddenChange={() => {}}
      onSeekSegment={() => {}}
      playbackSpeed={1}
      segments={[{ id: 's1', startMs: 0, endMs: 1000 }]}
      timing={{ startMs: 0, endMs: 1000 }}
      video={video}
      videoSize="normal"
    />
  )
}

describe('DictationMediaPlayer', () => {
  test('an audio lesson gets the audio bar', () => {
    const { container } = renderMedia({
      audioUrl: 'https://res.cloudinary.com/demo/video/upload/a.mp3',
      durationSeconds: 1,
      sourceType: 'audio',
      title: 'Story',
      youtubeVideoId: null,
    })

    expect(container.querySelector('[data-audio-player]')).not.toBeNull()
    expect(container.querySelector('audio')).not.toBeNull()
  })

  test('a YouTube lesson keeps the video frame', () => {
    const { container } = renderMedia({
      audioUrl: null,
      durationSeconds: 60,
      sourceType: 'youtube',
      title: 'Talk',
      youtubeVideoId: 'dQw4w9WgXcQ',
    })

    expect(container.querySelector('[data-audio-player]')).toBeNull()
    expect(container.querySelector('audio')).toBeNull()
  })
})

import { describe, expect, test } from 'vitest'

import {
  getAudioTranscriptGate,
  parseTranscriptRequest,
} from './transcriptRouteDecisions'

const videoId = '507f1f77bcf86cd799439011'

describe('parseTranscriptRequest', () => {
  test('rejects invalid video ids', () => {
    expect(
      parseTranscriptRequest({
        videoId: 'not-object-id',
        rawText: 'People often miss the final sound in listening tests.',
      })
    ).toMatchObject({
      ok: false,
      status: 400,
    })
  })

  test('rejects empty transcript sources', () => {
    expect(
      parseTranscriptRequest({
        videoId,
        rawText: 'short',
      })
    ).toMatchObject({
      ok: false,
      status: 400,
    })
  })

  test('accepts manual transcript text with normalized source data', () => {
    const result = parseTranscriptRequest({
      videoId,
      rawText:
        'People often miss the final sound. This transcript will become dictation practice later.',
    })

    expect(result).toMatchObject({
      ok: true,
      data: {
        videoId,
        normalized: {
          sourceType: 'manualText',
          qualityStatus: 'warning',
        },
      },
    })
  })

  test('accepts uploaded caption file text with timed cues', () => {
    const result = parseTranscriptRequest({
      videoId,
      sourceType: 'captionFile',
      rawText: `WEBVTT

00:00:01.000 --> 00:00:02.500
People often miss final sounds.

00:00:03.000 --> 00:00:05.250
That matters in IELTS listening.`,
    })

    expect(result).toMatchObject({
      ok: true,
      data: {
        videoId,
        normalized: {
          sourceType: 'captionFile',
          qualityStatus: 'ready',
          cueCount: 2,
        },
      },
    })
  })
})

describe('getAudioTranscriptGate', () => {
  const audio = { sourceType: 'audio' as const }
  const youtube = { sourceType: 'youtube' as const }

  test('refuses an untimed primary transcript on an audio lesson', () => {
    expect(
      getAudioTranscriptGate({
        qualityFlags: ['manualText', 'untimed'],
        role: 'primary',
        video: audio,
      })
    ).toBe('audioNeedsTimedTranscript')
  })

  test('accepts a timed primary transcript on an audio lesson', () => {
    expect(
      getAudioTranscriptGate({
        qualityFlags: ['captionFile', 'timed'],
        role: 'primary',
        video: audio,
      })
    ).toBe(null)
  })

  test('leaves audio translation tracks alone', () => {
    expect(
      getAudioTranscriptGate({
        qualityFlags: ['untimed'],
        role: 'translation',
        video: audio,
      })
    ).toBe(null)
  })

  test('keeps accepting untimed YouTube transcripts', () => {
    expect(
      getAudioTranscriptGate({
        qualityFlags: ['untimed'],
        role: 'primary',
        video: youtube,
      })
    ).toBe(null)
    expect(
      getAudioTranscriptGate({
        qualityFlags: ['untimed'],
        role: 'primary',
        video: {},
      })
    ).toBe(null)
  })
})

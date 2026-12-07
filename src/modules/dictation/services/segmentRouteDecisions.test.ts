import { describe, expect, test } from 'vitest'

import {
  editBreaksAudioTiming,
  getSegmentBuildGuardDecision,
  getSegmentEditGuardDecision,
  parseSegmentEditRequest,
  parseSegmentIdParam,
  parseTranscriptIdParam,
} from './segmentRouteDecisions'

const transcript = {
  _id: '507f1f77bcf86cd799439011',
  qualityStatus: 'ready',
  sourceHash: 'source-hash-one',
}
const video = {
  _id: '507f1f77bcf86cd799439022',
  activeTranscriptId: transcript._id,
}

describe('segment route decisions', () => {
  test('rejects invalid route ids before database work', () => {
    expect(parseTranscriptIdParam('bad-id')).toMatchObject({
      ok: false,
      status: 400,
    })
    expect(parseSegmentIdParam('bad-id')).toMatchObject({
      ok: false,
      status: 400,
    })
  })

  test('validates segment edit payloads', () => {
    expect(
      parseSegmentEditRequest({
        action: 'edit',
        endMs: 1200,
        startMs: 2000,
        text: 'The timestamp order is wrong.',
      })
    ).toMatchObject({
      ok: false,
      status: 400,
    })

    expect(
      parseSegmentEditRequest({
        action: 'split',
        splitAt: 8,
      })
    ).toMatchObject({
      ok: true,
      data: {
        action: 'split',
      },
    })
  })

  test('accepts a setHints payload with a hint array', () => {
    expect(
      parseSegmentEditRequest({
        action: 'setHints',
        hints: ['London', 'They'],
      })
    ).toMatchObject({
      ok: true,
      data: { action: 'setHints', hints: ['London', 'They'] },
    })
  })

  test('accepts an empty setHints array', () => {
    expect(
      parseSegmentEditRequest({ action: 'setHints', hints: [] })
    ).toMatchObject({
      ok: true,
      data: { action: 'setHints', hints: [] },
    })
  })

  test('rejects a setHints payload whose hints are not strings', () => {
    expect(
      parseSegmentEditRequest({ action: 'setHints', hints: [1, 2] })
    ).toMatchObject({ ok: false, status: 400 })
  })

  test('accepts a resetHints payload', () => {
    expect(parseSegmentEditRequest({ action: 'resetHints' })).toMatchObject({
      ok: true,
      data: { action: 'resetHints' },
    })
  })

  test('accepts a setTranslation payload', () => {
    expect(
      parseSegmentEditRequest({
        action: 'setTranslation',
        language: 'vi',
        text: 'Xin chào',
      })
    ).toMatchObject({
      ok: true,
      data: { action: 'setTranslation', language: 'vi', text: 'Xin chào' },
    })
  })

  test('accepts an empty setTranslation text (clears the override)', () => {
    expect(
      parseSegmentEditRequest({
        action: 'setTranslation',
        language: 'vi',
        text: '',
      })
    ).toMatchObject({ ok: true, data: { action: 'setTranslation', text: '' } })
  })

  test('rejects a setTranslation payload with no language', () => {
    expect(
      parseSegmentEditRequest({ action: 'setTranslation', text: 'Xin chào' })
    ).toMatchObject({ ok: false, status: 400 })
  })

  test('blocks segment building when the transcript is missing', () => {
    expect(
      getSegmentBuildGuardDecision({
        transcript: null,
        video,
      })
    ).toMatchObject({
      status: 404,
    })
  })

  test('blocks segment building for stale active transcript state', () => {
    expect(
      getSegmentBuildGuardDecision({
        transcript,
        video: {
          ...video,
          activeTranscriptId: '507f1f77bcf86cd799439099',
        },
      })
    ).toMatchObject({
      status: 409,
    })
  })

  test('blocks segment editing when source hash is stale', () => {
    expect(
      getSegmentEditGuardDecision({
        segmentSourceHash: 'old-hash',
        transcript,
        video,
      })
    ).toMatchObject({
      status: 409,
    })
  })
})

describe('editBreaksAudioTiming', () => {
  const audio = { sourceType: 'audio' as const }
  const segment = { startMs: 1000, endMs: 3000 }

  test('blocks clearing a time on an audio lesson', () => {
    expect(
      editBreaksAudioTiming({
        edit: { action: 'edit', startMs: null, endMs: 2000 },
        segment,
        video: audio,
      })
    ).toBe(true)
    expect(
      editBreaksAudioTiming({
        edit: { action: 'edit', endMs: null },
        segment,
        video: audio,
      })
    ).toBe(true)
  })

  test('blocks a window that ends before it starts, after merging', () => {
    // Only the start moves, past the stored end.
    expect(
      editBreaksAudioTiming({
        edit: { action: 'edit', startMs: 5000 },
        segment,
        video: audio,
      })
    ).toBe(true)
    expect(
      editBreaksAudioTiming({
        edit: { action: 'edit', startMs: 3000, endMs: 3000 },
        segment,
        video: audio,
      })
    ).toBe(true)
  })

  test('allows edits that keep a real window', () => {
    expect(
      editBreaksAudioTiming({
        edit: { action: 'edit', startMs: 0, endMs: 2000 },
        segment,
        video: audio,
      })
    ).toBe(false)
    expect(
      editBreaksAudioTiming({ edit: { action: 'edit' }, segment, video: audio })
    ).toBe(false)
    expect(
      editBreaksAudioTiming({
        edit: { action: 'split' },
        segment,
        video: audio,
      })
    ).toBe(false)
  })

  test('never blocks YouTube lessons', () => {
    expect(
      editBreaksAudioTiming({
        edit: { action: 'edit', startMs: null, endMs: null },
        segment,
        video: { sourceType: 'youtube' },
      })
    ).toBe(false)
    expect(
      editBreaksAudioTiming({
        edit: { action: 'edit', startMs: null, endMs: null },
        segment,
        video: null,
      })
    ).toBe(false)
  })
})

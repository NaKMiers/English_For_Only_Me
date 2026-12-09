import { render } from '@testing-library/react'
import { describe, expect, test } from 'vitest'

import {
  AudioCardBand,
  audioLevelTone,
  audioWaveHeights,
} from './AudioCardBand'

describe('audioWaveHeights', () => {
  test('the same lesson always draws the same bars', () => {
    expect(audioWaveHeights('6b17a04b')).toEqual(audioWaveHeights('6b17a04b'))
  })

  test('two lessons draw different bars', () => {
    expect(audioWaveHeights('lesson-a')).not.toEqual(
      audioWaveHeights('lesson-b')
    )
  })

  test('bars stay between 22% and 100%', () => {
    const heights = audioWaveHeights('x', 40)

    expect(heights).toHaveLength(40)
    expect(Math.min(...heights)).toBeGreaterThanOrEqual(22)
    expect(Math.max(...heights)).toBeLessThanOrEqual(100)
  })
})

describe('audioLevelTone', () => {
  test('picks a colour per CEFR band', () => {
    expect(audioLevelTone('A2').band).toBe('bg-pastel-mint')
    expect(audioLevelTone('B1').band).toBe('bg-pastel-sky')
    expect(audioLevelTone('c1').band).toBe('bg-pastel-lilac')
    expect(audioLevelTone(null).band).toBe('bg-tint')
  })
})

describe('AudioCardBand', () => {
  test('faint bars before the lesson is done, solid after', () => {
    const before = render(
      <AudioCardBand
        done={false}
        id="v1"
        level="B2"
      />
    )

    expect(before.container.querySelectorAll('.opacity-45').length).toBe(24)
    before.unmount()

    const after = render(
      <AudioCardBand
        done
        id="v1"
        level="B2"
      />
    )

    expect(after.container.querySelector('.opacity-45')).toBeNull()
  })
})

import { render, screen } from '@testing-library/react'
import { describe, expect, test } from 'vitest'

import { AudioRunJourney } from './AudioRunJourney'

function stageOf(container: HTMLElement) {
  return container
    .querySelector('[data-run-stage]')
    ?.getAttribute('data-run-stage')
}

describe('AudioRunJourney', () => {
  test('shows one emoji and one line for the stage', () => {
    const view = render(
      <AudioRunJourney
        done={40}
        total={76}
      />
    )

    expect(stageOf(view.container)).toBe('halfway')
    expect(screen.getByText('🚀')).toBeTruthy()
    expect(screen.getByText('Past halfway, great work!')).toBeTruthy()
  })

  test('the final push counts the sentences left', () => {
    render(
      <AudioRunJourney
        done={74}
        total={76}
      />
    )

    expect(screen.getByText('Only 2 sentences left!')).toBeTruthy()
  })

  test('a finished run says so', () => {
    const view = render(
      <AudioRunJourney
        done={76}
        total={76}
      />
    )

    expect(stageOf(view.container)).toBe('done')
    expect(screen.getByText('Lesson complete!')).toBeTruthy()
  })
})

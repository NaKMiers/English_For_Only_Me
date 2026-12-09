import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, test } from 'vitest'

import { AdminTopicMediaKind } from './AdminTopicMediaKind'

function field(container: HTMLElement) {
  return container.querySelector('input[name="hasVideoMedia"]')
}

describe('AdminTopicMediaKind', () => {
  test('starts on Video and posts hasVideoMedia=on', () => {
    const { container } = render(<AdminTopicMediaKind />)

    expect(
      screen.getByRole('button', { name: 'Video' }).getAttribute('aria-pressed')
    ).toBe('true')
    expect((field(container) as HTMLInputElement).value).toBe('on')
  })

  test('switching to Audio drops the field, back to Video restores it', () => {
    const { container } = render(<AdminTopicMediaKind />)

    fireEvent.click(screen.getByRole('button', { name: 'Audio' }))
    expect(field(container)).toBeNull()
    expect(
      screen.getByRole('button', { name: 'Audio' }).getAttribute('aria-pressed')
    ).toBe('true')

    fireEvent.click(screen.getByRole('button', { name: 'Video' }))
    expect(field(container)).not.toBeNull()
  })

  test('a topic without the badge starts on Audio', () => {
    const { container } = render(<AdminTopicMediaKind defaultVideo={false} />)

    expect(field(container)).toBeNull()
    expect(
      screen.getByRole('button', { name: 'Audio' }).getAttribute('aria-pressed')
    ).toBe('true')
  })
})

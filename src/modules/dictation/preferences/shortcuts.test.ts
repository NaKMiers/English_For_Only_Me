import { renderHook } from '@testing-library/react'
import { describe, expect, test, vi } from 'vitest'

import { setupDom } from '@/test/setupDom'

import {
  getDictationShortcutAction,
  shouldIgnoreDictationShortcut,
  useDictationShortcuts,
} from './shortcuts'

setupDom()

describe('dictation shortcuts', () => {
  test('ignores unrelated editable controls', () => {
    const input = document.createElement('input')
    const select = document.createElement('select')
    const unrelatedTextarea = document.createElement('textarea')

    expect(shouldIgnoreDictationShortcut(input)).toBe(true)
    expect(shouldIgnoreDictationShortcut(select)).toBe(true)
    expect(shouldIgnoreDictationShortcut(unrelatedTextarea)).toBe(true)
  })

  test('allows the dictation answer box to opt into shortcuts', () => {
    const textarea = document.createElement('textarea')

    textarea.dataset.dictationShortcuts = 'allow'

    expect(shouldIgnoreDictationShortcut(textarea)).toBe(false)
  })

  test('maps Alt key tap to replay', () => {
    const event = new window.KeyboardEvent('keydown', {
      altKey: true,
      key: 'Alt',
    })

    expect(getDictationShortcutAction(event)).toBe('replay')
  })

  test('does not map the Command key to replay', () => {
    const event = new window.KeyboardEvent('keydown', {
      key: 'Meta',
      metaKey: true,
    })

    expect(getDictationShortcutAction(event)).toBeNull()
  })

  test('maps Ctrl + brackets to navigation', () => {
    const next = new window.KeyboardEvent('keydown', {
      ctrlKey: true,
      key: ']',
    })
    const previous = new window.KeyboardEvent('keydown', {
      ctrlKey: true,
      key: '[',
    })

    expect(getDictationShortcutAction(next)).toBe('next')
    expect(getDictationShortcutAction(previous)).toBe('previous')
  })

  test('maps Escape to the practice escape action', () => {
    const event = new window.KeyboardEvent('keydown', {
      key: 'Escape',
    })

    expect(getDictationShortcutAction(event)).toBe('escape')
  })
})

describe('useDictationShortcuts', () => {
  test('binds one listener and always calls the latest handler', () => {
    const addListener = vi.spyOn(window, 'addEventListener')
    const first = vi.fn()
    const second = vi.fn()
    const { rerender, unmount } = renderHook(
      ({ check }) =>
        useDictationShortcuts({ enabled: true, handlers: { check } }),
      { initialProps: { check: first } }
    )

    rerender({ check: second })
    rerender({ check: second })

    const keydownBindings = addListener.mock.calls.filter(
      ([type]) => type === 'keydown'
    )

    expect(keydownBindings).toHaveLength(1)

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }))

    expect(first).not.toHaveBeenCalled()
    expect(second).toHaveBeenCalledTimes(1)

    unmount()
    addListener.mockRestore()
  })
})

describe('useDictationShortcuts - modifier tap', () => {
  function setup() {
    const replay = vi.fn()
    const view = renderHook(() =>
      useDictationShortcuts({ enabled: true, handlers: { replay } })
    )

    return { replay, view }
  }

  const altDown = () =>
    window.dispatchEvent(
      new KeyboardEvent('keydown', { altKey: true, key: 'Alt' })
    )
  const altUp = () =>
    window.dispatchEvent(new KeyboardEvent('keyup', { key: 'Alt' }))

  test('replays when Alt is tapped and released', () => {
    const { replay, view } = setup()

    altDown()
    expect(replay).not.toHaveBeenCalled()
    altUp()
    expect(replay).toHaveBeenCalledTimes(1)

    view.unmount()
  })

  test('does not replay when the window blurs while Alt is held (Alt+Tab)', () => {
    const { replay, view } = setup()

    altDown()
    window.dispatchEvent(new Event('blur'))
    altUp()
    expect(replay).not.toHaveBeenCalled()

    view.unmount()
  })

  test('does not replay when Alt is used in a chord', () => {
    const { replay, view } = setup()

    altDown()
    window.dispatchEvent(
      new KeyboardEvent('keydown', { altKey: true, key: 'Tab' })
    )
    altUp()
    expect(replay).not.toHaveBeenCalled()

    view.unmount()
  })
})

describe('useDictationShortcuts - controls that own Enter', () => {
  test('Enter on a control inside [data-native-enter] does not check', () => {
    const check = vi.fn()
    const host = document.createElement('div')
    const button = document.createElement('button')

    host.setAttribute('data-native-enter', '')
    host.append(button)
    document.body.append(host)

    const { unmount } = renderHook(() =>
      useDictationShortcuts({ enabled: true, handlers: { check } })
    )

    button.dispatchEvent(
      new KeyboardEvent('keydown', { bubbles: true, key: 'Enter' })
    )
    expect(check).not.toHaveBeenCalled()

    document.body.dispatchEvent(
      new KeyboardEvent('keydown', { bubbles: true, key: 'Enter' })
    )
    expect(check).toHaveBeenCalledTimes(1)

    unmount()
    host.remove()
  })
})

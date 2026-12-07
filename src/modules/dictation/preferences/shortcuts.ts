'use client'

import { useEffect, useRef } from 'react'

export type DictationShortcutAction =
  'check' | 'escape' | 'next' | 'previous' | 'replay'

export interface DictationShortcutHandlers {
  check?: () => void
  escape?: () => void
  next?: () => void
  previous?: () => void
  replay?: () => void
}

const EDITABLE_ROLES = new Set(['combobox', 'searchbox', 'spinbutton'])

export function shouldIgnoreDictationShortcut(target: EventTarget | null) {
  if (!(target instanceof HTMLElement)) return false

  if (target.closest('[data-dictation-shortcuts="allow"]')) return false
  if (target.isContentEditable) return true

  const tagName = target.tagName.toLowerCase()

  if (tagName === 'input' || tagName === 'select' || tagName === 'textarea')
    return true

  const role = target.getAttribute('role')

  return role ? EDITABLE_ROLES.has(role) : false
}

export function getDictationShortcutAction(
  event: KeyboardEvent
): DictationShortcutAction | null {
  const key = event.key.toLowerCase()

  if (key === 'alt' && event.altKey && !event.repeat) return 'replay'
  if (event.altKey && key === ' ') return 'replay'
  if (!event.ctrlKey && !event.metaKey && !event.altKey && key === 'enter')
    return 'check'
  if (!event.ctrlKey && !event.metaKey && !event.altKey && key === 'escape')
    return 'escape'
  if (event.ctrlKey && key === ']') return 'next'
  if (event.ctrlKey && key === '[') return 'previous'

  return null
}

export function useDictationShortcuts({
  enabled,
  handlers,
}: {
  enabled: boolean
  handlers: DictationShortcutHandlers
}) {
  // Handlers change whenever the practice state does (every keystroke, while
  // typing). Reading them through a ref keeps one window listener bound for
  // the life of the page instead of re-binding it on each render.
  const handlersRef = useRef(handlers)

  useEffect(() => {
    handlersRef.current = handlers
  }, [handlers])

  useEffect(() => {
    if (!enabled) return

    // A bare Alt / Option press replays on RELEASE, and only if nothing else
    // happened in between: Alt+Tab switches apps, so the key never
    // comes back up here (the window blurs first) and must not replay.
    let isModifierTapPending = false

    function cancelModifierTap() {
      isModifierTapPending = false
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (shouldIgnoreDictationShortcut(event.target)) return

      const action = getDictationShortcutAction(event)
      const isModifierTap = event.key === 'Alt'

      // Any other key while a modifier is held makes it a chord, not a tap.
      if (!isModifierTap) cancelModifierTap()

      if (!action) return

      // Controls that own Enter (the audio bar's Play and sentence rail) get
      // their native click instead of grading the answer.
      if (
        action === 'check' &&
        event.target instanceof Element &&
        event.target.closest('[data-native-enter]')
      )
        return

      const handler = handlersRef.current[action]

      if (!handler) return

      event.preventDefault()

      if (isModifierTap) {
        isModifierTapPending = true

        return
      }

      handler()
    }

    function handleKeyUp(event: KeyboardEvent) {
      if (event.key !== 'Alt') return
      if (!isModifierTapPending) return

      cancelModifierTap()
      handlersRef.current.replay?.()
    }

    function handleVisibilityChange() {
      if (document.visibilityState === 'hidden') cancelModifierTap()
    }

    window.addEventListener('keydown', handleKeyDown)
    window.addEventListener('keyup', handleKeyUp)
    window.addEventListener('blur', cancelModifierTap)
    document.addEventListener('visibilitychange', handleVisibilityChange)

    return () => {
      window.removeEventListener('keydown', handleKeyDown)
      window.removeEventListener('keyup', handleKeyUp)
      window.removeEventListener('blur', cancelModifierTap)
      document.removeEventListener('visibilitychange', handleVisibilityChange)
    }
  }, [enabled])
}

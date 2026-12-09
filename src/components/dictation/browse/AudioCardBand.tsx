import { Headphones } from 'lucide-react'
import type { ReactNode } from 'react'

import { cn } from '@/lib/utils'

/** Colours per CEFR band: A greens, B blues, C purples, no level a neutral. */
const LEVEL_TONES = {
  A: {
    band: 'bg-pastel-mint',
    bar: 'bg-accent-green',
    icon: 'text-accent-green',
  },
  B: { band: 'bg-pastel-sky', bar: 'bg-accent-blue', icon: 'text-accent-blue' },
  C: {
    band: 'bg-pastel-lilac',
    bar: 'bg-accent-purple',
    icon: 'text-accent-purple',
  },
  none: { band: 'bg-tint', bar: 'bg-ink-soft', icon: 'text-ink-soft' },
} as const

export function audioLevelTone(level: string | null) {
  const band = level?.trim().charAt(0).toUpperCase()

  return band === 'A' || band === 'B' || band === 'C'
    ? LEVEL_TONES[band]
    : LEVEL_TONES.none
}

const BAR_COUNT = 24

/**
 * A waveform that belongs to one lesson: the same id always draws the same
 * bars (server and client agree), and two lessons almost never look alike,
 * so a long list of audio cards stops being a wall of text.
 */
export function audioWaveHeights(id: string, count = BAR_COUNT) {
  // FNV-1a over the id, then a small LCG for the bars.
  let seed = 2166136261

  for (let index = 0; index < id.length; index++) {
    seed ^= id.charCodeAt(index)
    seed = Math.imul(seed, 16777619) >>> 0
  }

  const next = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return (seed >>> 8) / 16777216
  }
  // Each lesson gets its own loud spot, so the shapes differ at a glance.
  const peak = next()

  return Array.from({ length: count }, (_, index) => {
    const distance = Math.abs(index / (count - 1) - peak)
    const envelope = 1 - Math.min(distance * 1.4, 0.75)

    return Math.round(22 + 78 * envelope * (0.3 + 0.7 * next()))
  })
}

/**
 * The audio card's header: a pastel band in its level's colour, a headphones
 * mark and the lesson's own waveform beside it. Bars are
 * solid once the lesson is done, faint before. Decorative: the card names
 * the lesson.
 */
export function AudioCardBand({
  done,
  id,
  level,
  trailing,
}: {
  done: boolean
  id: string
  level: string | null
  /** Top-right slot (the favourite heart). */
  trailing?: ReactNode
}) {
  const tone = audioLevelTone(level)

  return (
    <div
      className={cn(
        'rounded-control relative flex h-16 items-end gap-2.5 overflow-hidden px-2.5 pt-2 pb-2.5',
        tone.band
      )}
      data-audio-band=""
    >
      <span
        aria-hidden="true"
        className={cn(
          'pointer-events-none grid shrink-0 justify-items-start gap-0.5',
          tone.icon
        )}
      >
        <Headphones className="size-5" />
      </span>
      <span
        aria-hidden="true"
        className="pointer-events-none flex h-8 min-w-0 flex-1 items-end gap-[2px]"
      >
        {audioWaveHeights(id).map((height, index) => (
          <span
            className={cn(
              'min-w-0 flex-1 rounded-full',
              tone.bar,
              !done && 'opacity-45'
            )}
            key={index}
            style={{ height: `${height}%` }}
          />
        ))}
      </span>
      {trailing ? (
        <span className="pointer-events-auto absolute top-1 right-1 z-10">
          {trailing}
        </span>
      ) : null}
    </div>
  )
}

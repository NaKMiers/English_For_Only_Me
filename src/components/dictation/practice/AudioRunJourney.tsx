'use client'

import { useMessages } from '@/i18n/client'
import { plural } from '@/i18n/format'
import { cn } from '@/lib/utils'

import { pickRunStage, RUN_STAGE_EMOJI, type RunStage } from './runJourney'

interface Props {
  className?: string
  /** Sentences behind the learner in this run. */
  done: number
  total: number
}

/**
 * Each stage's line in its own colours (the gradient repeats once so the
 * sweep loops without a seam): calm blues at the start, warm orange for the
 * final push, the whole palette for the finish.
 */
const STAGE_GRADIENT: Record<RunStage, string> = {
  start: 'from-accent-blue via-accent-purple to-accent-blue',
  warmup: 'from-accent-green via-accent-blue to-accent-green',
  rolling: 'from-accent-purple via-accent-pink to-accent-purple',
  halfway: 'from-accent-blue via-accent-pink to-accent-blue',
  almost: 'from-accent-orange via-brand to-accent-orange',
  done: 'from-accent-orange via-accent-pink to-accent-orange',
}

/**
 * The audio lesson's cheer, in the space a video frame would take: one big
 * emoji and one short line, both picked by how far the run has come. No
 * frame and no numbers (the rail above already counts): a single thing that
 * changes as the learner moves on. The emoji pops in and bobs, and the line
 * rises in with a slow colour sweep, so it feels alive without asking for
 * attention.
 */
export function AudioRunJourney({ className, done, total }: Props) {
  const text = useMessages().dictation.runJourney
  const safeDone = Math.min(Math.max(done, 0), total)
  const stage = pickRunStage(safeDone, total)
  const line =
    stage === 'almost'
      ? plural(text.stages.almost, total - safeDone)
      : text.stages[stage]

  return (
    // Keyed by stage: the new emoji and line play their entrance again when
    // the learner reaches it.
    <p
      key={stage}
      aria-live="polite"
      className={cn(
        'grid justify-items-center gap-5 px-4 text-center',
        className
      )}
      data-run-stage={stage}
    >
      <span
        aria-hidden="true"
        className="cheer-pop inline-block"
      >
        <span className="cheer-bob inline-block text-6xl leading-none drop-shadow-sm">
          {RUN_STAGE_EMOJI[stage]}
        </span>
      </span>
      <span
        className={cn(
          'cheer-shine bg-linear-to-r bg-clip-text font-sans text-xl leading-snug font-semibold text-transparent sm:text-2xl',
          STAGE_GRADIENT[stage]
        )}
      >
        {line}
      </span>
    </p>
  )
}

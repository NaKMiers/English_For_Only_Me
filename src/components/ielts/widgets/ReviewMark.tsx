'use client'

import { ArrowRight, Check, CircleDashed, X } from 'lucide-react'

import { useMessages } from '@/i18n/client'
import { cn } from '@/lib/utils'

import type { IeltsReviewMark } from './answerContext'

/**
 * A tick for right, a cross for wrong, a dashed circle for blank: colour
 * always comes with an icon (a11y rule), and the icon says it all, so the
 * word ("Correct", "Wrong", "Blank") stays for screen readers and the
 * tooltip only. Then the accepted answer in green after an arrow.
 */
export function ReviewMark({
  className,
  mark,
  showAccepted = true,
}: {
  className?: string
  mark: IeltsReviewMark
  showAccepted?: boolean
}) {
  const t = useMessages().ielts.widgets
  const labels = t.marks
  const Icon =
    mark.outcome === 'correct'
      ? Check
      : mark.outcome === 'wrong'
        ? X
        : CircleDashed

  return (
    <span
      className={cn(
        'rounded-tag inline-flex flex-wrap items-center gap-1 px-1.5 py-0.5 text-sm font-semibold',
        mark.outcome === 'correct'
          ? 'bg-lesson-correct/10 text-lesson-correct'
          : // A blank costs the point like a wrong answer: same red.
            'bg-danger-soft text-danger',
        className
      )}
      title={labels[mark.outcome]}
    >
      <Icon
        aria-hidden="true"
        className="size-4"
      />
      <span className="sr-only">{labels[mark.outcome]}</span>
      {showAccepted && mark.outcome !== 'correct' && mark.accepted.length ? (
        <>
          <ArrowRight
            aria-hidden="true"
            className="text-ink size-3.5"
          />
          <span className="text-lesson-correct font-bold">
            <span className="sr-only">{t.answerPrefix} </span>
            {mark.accepted.join(' / ')}
          </span>
        </>
      ) : null}
    </span>
  )
}

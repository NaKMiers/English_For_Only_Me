'use client'

import { CheckCheck } from 'lucide-react'

import { InlineNotice } from '@/components/common/InlineNotice'
import { ExamButton } from '@/components/ielts/ui'
import { useMessages } from '@/i18n/client'
import { format } from '@/i18n/format'
import { formatNodes } from '@/i18n/formatNodes'
import { cn } from '@/lib/utils'

interface Props {
  /** Classes for the button row (`lg:hidden`: the footer has it there). */
  className?: string
  /**
   * The last check failed: said here, under the questions it was about, on
   * every screen size (not in the exam-wide notice bar).
   */
  error?: string | null
  /**
   * The check on screen for this part, or null when there is none. `edited`
   * once an answer changed since: the button then checks again; before
   * that, pressing it hides the check.
   */
  check: { raw: number; total: number; edited?: boolean } | null
  /** A check that waits on a request; a part is checked at once. */
  checking?: boolean
  /** "Part 1", "Passage 2". */
  label: string
  onCheck: () => void
}

/**
 * Practice: the end of a part's questions. A check button, then the part's
 * score beside it; the marks show under each question. Pressed again with
 * no answer changed, the button hides the check.
 */
export function CheckPartPanel({
  check,
  checking = false,
  className,
  error = null,
  label,
  onCheck,
}: Props) {
  const t = useMessages().ielts.check

  return (
    <div className="grid gap-2">
      {error ? <InlineNotice tone="error">{error}</InlineNotice> : null}
      <div
        className={cn(
          'flex flex-wrap items-center justify-end gap-3',
          className
        )}
      >
        {/* Always mounted, so the score is announced when it arrives. */}
        <p
          aria-live="polite"
          className="text-sm empty:hidden"
        >
          {check
            ? formatNodes(t.correct, {
                score: (
                  <strong className="font-sans font-semibold tabular-nums">
                    {check.raw}/{check.total}
                  </strong>
                ),
              })
            : null}
        </p>
        <ExamButton
          disabled={checking}
          icon={
            <CheckCheck
              aria-hidden="true"
              className="size-4"
            />
          }
          onClick={onCheck}
          tone="paper"
          type="button"
        >
          {checking
            ? t.checking
            : check
              ? check.edited
                ? t.checkAgain
                : t.hide
              : format(t.check, { part: label })}
        </ExamButton>
      </div>
    </div>
  )
}

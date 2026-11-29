import {
  Check,
  ChevronRight,
  CircleDashed,
  GraduationCap,
  Play,
  X,
} from 'lucide-react'
import Link from 'next/link'

import { MODULE_THEMES } from '@/constants/theme'
import { format } from '@/i18n/format'
import type { Messages } from '@/i18n/messages'
import { cn } from '@/lib/utils'
import {
  type IeltsSkillResult,
  type IeltsTestResults,
  overallOfResults,
} from '@/modules/ielts/attempts/testResults'
import type { IeltsSkill } from '@/modules/ielts/constants'

import { SKILL_ICONS } from '../catalogue/SkillPips'

interface Props {
  messages: Messages
  /** The mode these results belong to; a skill not taken opens it there. */
  mode?: 'practice' | 'mock'
  /** The learner's latest finished attempt per skill. */
  results: IeltsTestResults
  /** The test's skills, in test order. */
  skills: IeltsSkill[]
  slug: string
  targetBand: number
}

const VALUE_CLASS =
  'font-sans leading-none font-medium tracking-tight tabular-nums'

/** A card: its name in the top left, the number centred in what is left. */
const CARD_CLASS =
  'border-line rounded-panel grid min-h-44 grid-rows-[auto_1fr] gap-4 border p-5'

/** Band when there is one, else the raw score, else a dash. */
function headline(result: IeltsSkillResult | undefined) {
  if (!result) return '-'
  if (result.band !== null) return result.band.toFixed(1)
  if (result.raw !== null && result.total !== null)
    return `${result.raw}/${result.total}`

  return '-'
}

function SkillCard({
  className,
  messages,
  mode,
  result,
  skill,
  slug,
}: {
  className?: string
  messages: Messages
  mode: 'practice' | 'mock'
  result: IeltsSkillResult | undefined
  skill: IeltsSkill
  slug: string
}) {
  const t = messages.ielts
  const Icon = SKILL_ICONS[skill]
  const marks = t.widgets.marks
  const ungraded = result?.tasks.some(task => task.band === null) ?? false

  return (
    <Link
      className={cn(
        CARD_CLASS,
        'bg-surface shadow-card soft-press hover-pop',
        className
      )}
      data-result-card={skill}
      // A skill not taken yet opens its runner, a taken one its review.
      href={
        result
          ? `/ielts/attempts/${result.attemptId}`
          : `/ielts/${slug}/${skill}${mode === 'mock' ? '/mock' : ''}`
      }
    >
      <span className="flex items-center gap-3">
        <span
          aria-hidden="true"
          className="bg-pastel-peach text-accent-orange grid size-10 shrink-0 place-items-center rounded-full"
        >
          <Icon className="size-5" />
        </span>
        <span className="min-w-0 flex-1 font-sans text-lg leading-tight font-medium">
          {t.skills[skill]}
        </span>
        <ChevronRight
          aria-hidden="true"
          className="text-ink-soft size-4 shrink-0"
        />
      </span>
      {/* The number and what it is made of, centred as one group. */}
      <span className="flex flex-wrap items-center justify-center gap-x-8 gap-y-3">
        <span className={cn(VALUE_CLASS, 'text-5xl')}>{headline(result)}</span>
        {!result ? (
          <span className="text-ink-soft inline-flex items-center gap-1.5 text-sm font-medium">
            <Play
              aria-hidden="true"
              className="size-3.5 fill-current"
            />
            {format(t.resultHead.start, { skill: t.skills[skill] })}
          </span>
        ) : result.counts ? (
          <span className="grid gap-1 text-sm font-medium tabular-nums">
            <span className="text-lesson-correct flex items-center gap-1.5">
              <Check
                aria-hidden="true"
                className="size-4"
              />
              <span className="sr-only">{marks.correct}</span>
              {result.counts.correct}
            </span>
            <span className="text-danger flex items-center gap-1.5">
              <X
                aria-hidden="true"
                className="size-4"
              />
              <span className="sr-only">{marks.wrong}</span>
              {result.counts.wrong}
            </span>
            <span className="text-ink-soft flex items-center gap-1.5">
              <CircleDashed
                aria-hidden="true"
                className="size-4"
              />
              <span className="sr-only">{marks.blank}</span>
              {result.counts.blank}
            </span>
          </span>
        ) : (
          <span className="grid gap-1 text-sm tabular-nums">
            {result.tasks.map(task => (
              <span
                className="flex items-center justify-between gap-3"
                key={task.task}
              >
                <span className="text-ink-soft">
                  {format(t.parts.task, { part: task.task })}
                </span>
                <span className="font-medium">
                  {task.band !== null ? task.band.toFixed(1) : '-'}
                </span>
              </span>
            ))}
            {ungraded ? (
              <span className="text-ink-soft text-xs">
                {t.testResult.notGraded}
              </span>
            ) : null}
          </span>
        )}
      </span>
    </Link>
  )
}

/**
 * The last skill card stretches over what its row has left, so the three
 * column board never ends on a hole (two skills left: the second is wide).
 */
function lastSpan(skillCount: number) {
  // The first row holds one skill beside the wide Overall card.
  const inLastRow = (skillCount - 1) % 3

  return inLastRow === 1
    ? 'sm:col-span-3'
    : inLastRow === 2
      ? 'sm:col-span-2'
      : undefined
}

/**
 * A test's results at a glance: the first skill beside a wide Overall card,
 * then the other skills, each with the learner's latest result. A skill card
 * opens that skill's full review (or its runner when it was not taken yet).
 */
export function TestResultBoard({
  messages,
  mode = 'practice',
  results,
  skills,
  slug,
  targetBand,
}: Props) {
  const t = messages.ielts
  const overall = overallOfResults(results)
  const banded = skills.filter(
    skill => (results[skill]?.band ?? null) !== null
  ).length
  const [first, ...rest] = skills
  const card = (skill: IeltsSkill, className?: string) => (
    <SkillCard
      className={className}
      key={skill}
      messages={messages}
      mode={mode}
      result={results[skill]}
      skill={skill}
      slug={slug}
    />
  )

  return (
    <section
      aria-labelledby="ielts-test-result-overall"
      className="grid gap-3 sm:grid-cols-3"
      data-result-board=""
    >
      {first ? card(first) : null}
      {/* Static (no hover-pop): the one block here that is not a link. On
          phones, where the cards stack, it leads the column. */}
      <div
        className={cn(
          CARD_CLASS,
          'order-first bg-linear-160 sm:order-none sm:col-span-2',
          MODULE_THEMES.ielts.gradient
        )}
        data-result-card="overall"
      >
        <h2
          className="flex items-center gap-3 font-sans text-lg leading-tight font-medium"
          id="ielts-test-result-overall"
        >
          <span
            aria-hidden="true"
            className="bg-surface text-accent-orange grid size-10 shrink-0 place-items-center rounded-full"
          >
            <GraduationCap className="size-5" />
          </span>
          {t.testResult.overall}
        </h2>
        <div className="grid place-content-center justify-items-center gap-3">
          <p className={cn(VALUE_CLASS, 'text-6xl')}>
            {overall !== null ? overall.toFixed(1) : '-'}
          </p>
          <p className="text-ink-soft flex flex-wrap items-center justify-center gap-x-2 gap-y-1 text-center text-sm">
            <span>
              {format(t.testPage.target, { band: targetBand.toFixed(1) })}
            </span>
            <span aria-hidden="true">·</span>
            <span>
              {format(t.resultHead.banded, {
                done: banded,
                total: skills.length,
              })}
            </span>
          </p>
        </div>
      </div>
      {rest.map((skill, index) =>
        card(
          skill,
          index === rest.length - 1 ? lastSpan(skills.length) : undefined
        )
      )}
    </section>
  )
}

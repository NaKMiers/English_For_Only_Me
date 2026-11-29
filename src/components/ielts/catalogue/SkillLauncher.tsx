'use client'

import { ChevronRight, GraduationCap, Play } from 'lucide-react'
import Link from 'next/link'
import { useState } from 'react'

import { InlineNotice } from '@/components/common/InlineNotice'
import { ExamButton } from '@/components/ielts/ui'
import { Segmented } from '@/components/ui/segmented'
import { useMessages } from '@/i18n/client'
import { format } from '@/i18n/format'
import { cn } from '@/lib/utils'
import type { IeltsSkill } from '@/modules/ielts/constants'

import { SKILL_ICONS } from './SkillPips'

export type Mode = 'practice' | 'mock'

interface Props {
  /** The skill the test's one Go opens: its card wears the pink ring. */
  isNext?: boolean
  /** Practice or mock, chosen once for the whole test. */
  mode: Mode
  /**
   * Most recent finished attempt, linked straight to its review: its band or
   * score.
   */
  latest: { href: string; label: string } | null
  /** Why the timed test cannot start (listening without audio), or null. */
  mockBlockedReason: string | null
  /**
   * Every part of the skill as a small pill, done or not: its name ("Part 1",
   * "Passage 2", "Task 1"), then right answers out of the part's questions
   * (for Writing, the task's band), or `null` while there is no score, which
   * draws an empty dashed pill.
   */
  parts: Array<{ label: string; part: number; value: string | null }>
  /** The quiet line under the name per mode, e.g. "3 passages" / "60 min". */
  meta: Record<Mode, string>
  skill: IeltsSkill
  slug: string
  title: string
}

const MODES: Mode[] = ['practice', 'mock']
const NO_NEXT = { practice: null, mock: null }
const NO_OVERALL = { practice: null, mock: null }

export function launchHref(slug: string, skill: IeltsSkill, mode: Mode) {
  return mode === 'mock'
    ? `/ielts/${slug}/${skill}/mock`
    : `/ielts/${slug}/${skill}`
}

/** A clickable zone of the card: it tints on hover, the card stays put. */
const ZONE =
  'group soft-press hover:bg-tint-soft focus-visible:ring-brand/40 outline-none transition-colors focus-visible:ring-4 focus-visible:ring-inset'

/**
 * One skill of a test as a card with two zones: the top (icon, name) opens
 * that skill in the chosen mode, the bottom (latest result and a pill per
 * part) opens that result. Without a result the bottom is not a link; a mock
 * that cannot start has no top link, only its reason.
 */
export function SkillLauncher({
  isNext = false,
  latest,
  meta,
  mockBlockedReason,
  mode,
  parts,
  skill,
  slug,
  title,
}: Props) {
  const t = useMessages().ielts
  const SkillIcon = SKILL_ICONS[skill]
  const blocked = mode === 'mock' && mockBlockedReason !== null
  // One line of round pills: the part's name, then its score. A part with
  // no score yet keeps its pill, empty and dashed, so what is left to do
  // shows at a glance.
  const pills = (
    <span
      className="flex flex-wrap gap-1.5"
      data-parts=""
    >
      {parts.map(item => (
        <span
          className={cn(
            'inline-flex min-h-6 items-baseline gap-1.5 rounded-full border px-2.5 py-0.5 text-xs whitespace-nowrap tabular-nums',
            item.value === null
              ? 'border-line-strong text-ink-soft border-dashed'
              : 'bg-tint-soft border-transparent'
          )}
          data-part-done={item.value === null ? undefined : ''}
          key={item.part}
        >
          {item.value === null ? (
            <>
              <span aria-hidden="true">{item.label}</span>
              <span className="sr-only">
                {format(t.launcher.noScore, { part: item.label })}
              </span>
            </>
          ) : (
            <>
              <span className="text-ink-soft">{item.label}</span>
              <span className="font-medium">{item.value}</span>
            </>
          )}
        </span>
      ))}
    </span>
  )

  const head = (
    <>
      <span
        aria-hidden="true"
        className="bg-pastel-peach text-accent-orange grid size-10 shrink-0 place-items-center rounded-full transition-transform group-hover:scale-110"
      >
        <SkillIcon className="size-5" />
      </span>
      <span className="grid min-w-0 flex-1">
        <span className="font-sans text-lg leading-tight font-medium">
          {title}
        </span>
        <span className="text-ink-soft text-xs">{meta[mode]}</span>
      </span>
    </>
  )
  const headClass = 'flex min-h-14 items-center gap-3 px-4 py-2'

  return (
    <section
      aria-label={title}
      className={cn(
        'border-line bg-surface rounded-panel keep-frame flex w-[80%] shrink-0 snap-start flex-col overflow-hidden border sm:w-auto',
        isNext && 'ring-brand/35 ring-4'
      )}
      data-next-skill={isNext ? '' : undefined}
    >
      {/* Top zone: the skill itself. */}
      {blocked ? (
        <div className={headClass}>{head}</div>
      ) : (
        <Link
          className={cn(headClass, ZONE)}
          data-skill-link=""
          href={launchHref(slug, skill, mode)}
        >
          {head}
        </Link>
      )}

      {/* Bottom zone: the latest result of this mode, when there is one. */}
      <div className="border-line flex flex-1 flex-col border-t">
        {latest ? (
          <Link
            className={cn(
              'grid flex-1 content-start gap-1.5 px-4 py-3 text-sm',
              ZONE
            )}
            data-result-link=""
            href={latest.href}
          >
            <span className="flex min-h-6 items-center justify-between gap-3">
              {t.launcher.latestResult}
              <span className="font-sans text-xs font-medium tabular-nums">
                {latest.label}
              </span>
            </span>
            {pills}
          </Link>
        ) : (
          <div className="px-4 py-3">{pills}</div>
        )}
        {/* A mock that cannot start says why, on its own card. */}
        {blocked ? (
          <div className="px-4 pb-3">
            <InlineNotice>{mockBlockedReason}</InlineNotice>
          </div>
        ) : null}
      </div>
    </section>
  )
}

type LauncherProps = Omit<Props, 'mode'>

/** One value per mode: practice and mock keep separate answers and results. */
type PerMode<T> = Record<Mode, T>

/** A skill as the test page hands it over: its results for both modes. */
export type TestLauncherSkill = Omit<
  LauncherProps,
  'isNext' | 'latest' | 'parts'
> & {
  latest: PerMode<Props['latest']>
  parts: PerMode<Props['parts']>
}

/**
 * A test as one launcher: the Practice / Mock switch with the way to the
 * test's result board beside it (the overall band), the skills side by
 * side (three columns from sm, a swipeable row with the next card peeking on
 * phones), then the page's one Go. Go opens the skill to take next (the
 * first without a band, else the first skill); a card opens its own skill.
 * A mock that cannot start is skipped. Everything a result feeds (latest
 * result, pills, overall, the next skill) follows the switch: a learner who
 * never sat a mock sees an empty test there, whatever they practised.
 */
export function TestLaunchers({
  nextSkill = NO_NEXT,
  overall: overallByMode = NO_OVERALL,
  skills,
}: {
  /** The skill to take next (`nextSkillOf`), or null when all are banded. */
  nextSkill?: PerMode<IeltsSkill | null>
  /**
   * The test's result board and its overall band ("-" without one), or null
   * while no skill has a result in that mode.
   */
  overall?: PerMode<{ href: string; value: string } | null>
  skills: TestLauncherSkill[]
}) {
  const t = useMessages().ielts
  const [mode, setMode] = useState<Mode>('practice')
  const overall = overallByMode[mode]
  const start = Math.max(
    0,
    skills.findIndex(item => item.skill === nextSkill[mode])
  )
  const target =
    [...skills.slice(start), ...skills.slice(0, start)].find(
      item => mode === 'practice' || item.mockBlockedReason === null
    ) ?? null

  return (
    <section className="grid gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Segmented
          className="w-fit"
          label={t.launcher.modeGroupTest}
          onChange={setMode}
          options={MODES.map(item => ({ label: t.modes[item], value: item }))}
          value={mode}
        />
        {overall ? (
          <Link
            className="border-line bg-surface soft-press hover-pop inline-flex min-h-11 items-center gap-2 rounded-full border py-1 pr-3 pl-1.5 text-sm"
            data-overall-link=""
            href={overall.href}
          >
            <span
              aria-hidden="true"
              className="bg-pastel-peach text-accent-orange grid size-8 shrink-0 place-items-center rounded-full"
            >
              <GraduationCap className="size-4" />
            </span>
            <span className="text-ink-soft">{t.testResult.overall}</span>
            <span className="font-sans font-medium tabular-nums">
              {overall.value}
            </span>
            <ChevronRight
              aria-hidden="true"
              className="text-ink-soft size-3.5 shrink-0"
            />
          </Link>
        ) : null}
      </div>
      <div className="flex snap-x snap-mandatory gap-2 overflow-x-auto pb-1 sm:grid sm:grid-cols-3 sm:overflow-visible sm:pb-0">
        {skills.map(item => (
          <SkillLauncher
            {...item}
            isNext={item.skill === target?.skill}
            key={item.skill}
            latest={item.latest[mode]}
            mode={mode}
            parts={item.parts[mode]}
          />
        ))}
      </div>
      {/* The page's one strong action: big, inked, with the same pink ring
          as the card of the skill it opens. */}
      {target ? (
        <ExamButton
          className="ring-brand/35 shadow-card mt-2 min-h-16 w-full gap-3 justify-self-center px-10 text-xl ring-4 sm:w-96"
          data-test-go=""
          href={launchHref(target.slug, target.skill, mode)}
          icon={
            <Play
              aria-hidden="true"
              className="size-5 fill-current"
            />
          }
          tone="ink"
        >
          <span className="flex items-baseline gap-2.5">
            {t.launcher.go}
            <span className="text-sm font-normal opacity-75">
              {target.title}
            </span>
          </span>
        </ExamButton>
      ) : null}
    </section>
  )
}

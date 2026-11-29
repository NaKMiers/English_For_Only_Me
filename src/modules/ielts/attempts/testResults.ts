import type { IeltsSkill } from '../constants'
import { roundOverallBand } from '../scoring/roundBand'
import type { IeltsAnswerOutcome } from '../scoring/scoreObjective'

/** The learner's latest finished attempt at one skill of a test. */
export interface IeltsSkillResult {
  attemptId: string
  skill: IeltsSkill
  /** `result.band`, or `writingBand` for writing; null without a band. */
  band: number | null
  raw: number | null
  total: number | null
  /** Listening / Reading: answers right, wrong and left blank. */
  counts: Record<IeltsAnswerOutcome, number> | null
  /**
   * Listening / Reading: the score of each part the attempt covered.
   * `answered` 0 means the part was left untouched (every answer blank).
   */
  parts: { part: number; raw: number; total: number; answered: number }[]
  /** Writing: each task's band, null until it is graded. */
  tasks: { task: 1 | 2; band: number | null }[]
}

export type IeltsTestResults = Partial<Record<IeltsSkill, IeltsSkillResult>>

type LeanRow = Record<string, unknown>

/** Shapes a lean attempt (result and writing feedback fields) for the board. */
export function toSkillResult(row: LeanRow): IeltsSkillResult {
  const skill = row.skill as IeltsSkill
  const result = row.result as {
    raw?: number
    total?: number
    band?: number | null
    perQuestion?: { outcome?: IeltsAnswerOutcome; part?: number }[]
    perPart?: { part?: number; raw?: number; total?: number }[]
  } | null
  const feedback = (row.writingFeedback ?? {}) as Record<
    string,
    { status?: string; band?: number | null } | undefined
  >
  const counts = result?.perQuestion ? { correct: 0, wrong: 0, blank: 0 } : null

  const answered = new Map<number, number>()

  if (counts)
    for (const { outcome, part } of result?.perQuestion ?? []) {
      if (outcome && outcome in counts) counts[outcome] += 1
      if (outcome !== 'blank')
        answered.set(Number(part), (answered.get(Number(part)) ?? 0) + 1)
    }

  return {
    attemptId: String(row._id),
    skill,
    band:
      skill === 'writing'
        ? ((row.writingBand as number | null) ?? null)
        : (result?.band ?? null),
    raw: typeof result?.raw === 'number' ? result.raw : null,
    total: typeof result?.total === 'number' ? result.total : null,
    counts: skill === 'writing' ? null : counts,
    parts:
      skill === 'writing'
        ? []
        : (result?.perPart ?? [])
            .map(item => ({
              part: Number(item.part),
              raw: Number(item.raw ?? 0),
              total: Number(item.total ?? 0),
              // Without per-question rows, a scored part counts as done.
              answered: counts
                ? (answered.get(Number(item.part)) ?? 0)
                : Number(item.total ?? 0),
            }))
            .sort((left, right) => left.part - right.part),
    tasks:
      skill === 'writing'
        ? ([1, 2] as const).flatMap(task => {
            const item = feedback[String(task)]

            return item
              ? [
                  {
                    task,
                    band:
                      item.status === 'done' && typeof item.band === 'number'
                        ? item.band
                        : null,
                  },
                ]
              : []
          })
        : [],
  }
}

/**
 * The test's overall band: the mean of the skills that have a band, rounded
 * the IELTS way. Null until one skill is banded.
 */
export function overallOfResults(results: IeltsTestResults): number | null {
  const bands = Object.values(results).flatMap(result =>
    result && result.band !== null ? [result.band] : []
  )

  if (bands.length === 0) return null

  return roundOverallBand(
    bands.reduce((sum, band) => sum + band, 0) / bands.length
  )
}

/** A test's result board for one mode (practice is the plain URL). */
export function ieltsBoardHref(testSlug: string, mode: string) {
  return mode === 'mock'
    ? `/ielts/${testSlug}/result?mode=mock`
    : `/ielts/${testSlug}/result`
}

/**
 * Where a finished attempt lands: the test's result board for its mode, or
 * the attempt's own result for a drill (it belongs to no test).
 */
export function ieltsResultHref(attempt: {
  id: string
  mode: string
  testSlug: string
}) {
  return attempt.testSlug
    ? ieltsBoardHref(attempt.testSlug, attempt.mode)
    : `/ielts/attempts/${attempt.id}`
}

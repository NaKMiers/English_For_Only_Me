import 'server-only'

import { IeltsAttemptModel } from '@/models/ielts/IeltsAttemptModel'

import {
  type IeltsAttemptMode,
  type IeltsAttemptStatus,
  IELTS_SKILLS,
  type IeltsSkill,
} from '../constants'
import { type IeltsBandedAttempt, overallEstimate } from '../scoring/overall'
import {
  bestBandsByTest,
  type IeltsTestBandRow,
  type IeltsTestBands,
} from './testBands'
import { type IeltsTestResults, toSkillResult } from './testResults'

/** One row of the learner's history (no answers, no key). */
export interface IeltsAttemptSummary {
  id: string
  testSlug: string
  testTitle: string
  testVersion: number
  skill: IeltsSkill
  mode: IeltsAttemptMode
  part: number | null
  status: IeltsAttemptStatus
  startedAt: string
  deadlineAt: string | null
  raw: number | null
  total: number | null
  band: number | null
}

type LeanRow = Record<string, unknown>

function toSummary(row: LeanRow): IeltsAttemptSummary {
  const result = row.result as {
    raw?: number
    total?: number
    band?: number | null
  } | null
  const scope = row.scope as { kind?: string; part?: number | null } | undefined
  const skill = row.skill as IeltsSkill

  return {
    id: String(row._id),
    testSlug: String(row.testSlug ?? ''),
    testTitle: String(row.testTitle ?? ''),
    testVersion: Number(row.testVersion ?? 0),
    skill,
    mode: row.mode as IeltsAttemptMode,
    part: scope?.kind === 'part' ? Number(scope.part) : null,
    status: row.status as IeltsAttemptStatus,
    startedAt: new Date(row.startedAt as string).toISOString(),
    deadlineAt: row.deadlineAt
      ? new Date(row.deadlineAt as string).toISOString()
      : null,
    raw: typeof result?.raw === 'number' ? result.raw : null,
    total: typeof result?.total === 'number' ? result.total : null,
    band:
      skill === 'writing'
        ? ((row.writingBand as number | null) ?? null)
        : (result?.band ?? null),
  }
}

const SUMMARY_FIELDS = {
  testSlug: 1,
  testTitle: 1,
  testVersion: 1,
  skill: 1,
  mode: 1,
  scope: 1,
  status: 1,
  startedAt: 1,
  deadlineAt: 1,
  'result.raw': 1,
  'result.total': 1,
  'result.band': 1,
  writingBand: 1,
}

export async function listIeltsAttempts(
  ownerId: string,
  { limit = 30, testSlug }: { limit?: number; testSlug?: string } = {}
): Promise<IeltsAttemptSummary[]> {
  const rows = await IeltsAttemptModel.find(
    { ownerId, ...(testSlug ? { testSlug } : {}) },
    SUMMARY_FIELDS
  )
    .sort({ startedAt: -1 })
    .limit(limit)
    .lean()

  return rows.map(row => toSummary(row as LeanRow))
}

/**
 * The owner's latest finished attempt at each skill of a test in one mode,
 * for the test page and its result board. Practice and mock never mix: each
 * mode has its own results. One small query per skill, so a skill redone
 * many times never pushes the others out of a shared limit.
 */
export async function readLatestTestResults(
  ownerId: string,
  testSlug: string,
  mode: 'practice' | 'mock'
): Promise<IeltsTestResults> {
  const rows = await Promise.all(
    IELTS_SKILLS.map(skill =>
      IeltsAttemptModel.findOne(
        { ownerId, testSlug, skill, mode, status: { $ne: 'in_progress' } },
        {
          skill: 1,
          'result.raw': 1,
          'result.total': 1,
          'result.band': 1,
          'result.perQuestion.outcome': 1,
          'result.perQuestion.part': 1,
          'result.perPart': 1,
          writingBand: 1,
          writingFeedback: 1,
        }
      )
        .sort({ startedAt: -1 })
        .lean()
    )
  )
  const results: IeltsTestResults = {}

  for (const row of rows)
    if (row) {
      const result = toSkillResult(row as LeanRow)

      results[result.skill] = result
    }

  return results
}

/** Overall estimate from the owner's full-skill banded attempts. */
export async function readIeltsOverall(ownerId: string) {
  const rows = await IeltsAttemptModel.find(
    {
      ownerId,
      status: { $in: ['scored', 'submitted'] },
      mode: { $in: ['practice', 'mock'] },
      'scope.kind': 'skill',
    },
    {
      skill: 1,
      testId: 1,
      testVersion: 1,
      sessionId: 1,
      scoredAt: 1,
      submittedAt: 1,
      'result.band': 1,
      writingBand: 1,
    }
  )
    .sort({ startedAt: -1 })
    .limit(60)
    .lean()

  const banded: IeltsBandedAttempt[] = []

  for (const row of rows as LeanRow[]) {
    const skill = row.skill as IeltsSkill
    const band =
      skill === 'writing'
        ? (row.writingBand as number | null)
        : ((row.result as { band?: number | null } | null)?.band ?? null)

    if (typeof band !== 'number') continue

    banded.push({
      skill,
      band,
      testId: String(row.testId ?? ''),
      testVersion: Number(row.testVersion ?? 0),
      sessionId: (row.sessionId as string | null) ?? null,
      scoredAt: new Date(
        (row.scoredAt ?? row.submittedAt ?? Date.now()) as string
      ),
    })
  }

  return overallEstimate(banded)
}

/**
 * Best band per skill for every test the owner has a full-skill band on, so
 * the catalogue can mark tests already done. Part and drill attempts carry no
 * band and are left out.
 */
export async function readIeltsTestBands(
  ownerId: string
): Promise<IeltsTestBands> {
  const rows = await IeltsAttemptModel.find(
    {
      ownerId,
      testId: { $ne: null },
      status: { $in: ['scored', 'submitted'] },
      mode: { $in: ['practice', 'mock'] },
      'scope.kind': 'skill',
    },
    { testId: 1, skill: 1, 'result.band': 1, writingBand: 1 }
  ).lean()

  const banded: IeltsTestBandRow[] = []

  for (const row of rows as LeanRow[]) {
    const skill = row.skill as IeltsSkill
    const band =
      skill === 'writing'
        ? (row.writingBand as number | null)
        : ((row.result as { band?: number | null } | null)?.band ?? null)

    if (typeof band === 'number')
      banded.push({ testId: String(row.testId), skill, band })
  }

  return bestBandsByTest(banded)
}

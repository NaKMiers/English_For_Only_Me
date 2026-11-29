import type { Metadata } from 'next'
import { GraduationCap } from 'lucide-react'
import { notFound } from 'next/navigation'

import { AppTopbar } from '@/components/common/AppTopbar'
import { PageHeader } from '@/components/common/PageHeader'
import { PageShell } from '@/components/common/PageShell'
import { hasMongoDbUri } from '@/constants/environments'
import { format, plural } from '@/i18n/format'
import { getMessages } from '@/i18n/server'
import { connectDatabase } from '@/lib/db/connectDatabase'
import { requirePageUser } from '@/lib/auth/currentUser'
import {
  listIeltsAttempts,
  readLatestTestResults,
} from '@/modules/ielts/attempts/attemptQueries'
import { bandsFromAttempts } from '@/modules/ielts/attempts/testBands'
import {
  ieltsBoardHref,
  type IeltsSkillResult,
  overallOfResults,
} from '@/modules/ielts/attempts/testResults'
import { IELTS_SKILLS, IELTS_TIMERS } from '@/modules/ielts/constants'
import { readPublishedIeltsTest } from '@/modules/ielts/tests/testReaders'
import { listIeltsTestVocabForLearner } from '@/modules/ielts/vocab/testVocabService'
import {
  type Mode,
  TestLaunchers,
} from '@/components/ielts/catalogue/SkillLauncher'
import { nextSkillOf } from '@/components/ielts/catalogue/testPath'
import { TestVocabPanel } from '@/components/ielts/catalogue/TestVocabPanel'
import { ExamSheet } from '@/components/ielts/ui'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

interface Props {
  params: Promise<{ slug: string }>
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const [{ slug }, t] = await Promise.all([params, getMessages()])

  return { title: format(t.ielts.meta.testTitle, { slug }) }
}

export default async function IeltsTestPage({ params }: Props) {
  const [{ slug }, messages] = await Promise.all([params, getMessages()])
  const t = messages.ielts

  if (!hasMongoDbUri() || !/^[a-z0-9-]{1,80}$/.test(slug)) notFound()

  const [user] = await Promise.all([requirePageUser(), connectDatabase()])
  // Practice and mock keep separate results: the page shows the ones of the
  // mode picked on the switch, so a test never sat as a mock reads empty
  // there.
  const [test, attempts, practiceResults, mockResults, vocab] =
    await Promise.all([
      readPublishedIeltsTest(slug),
      listIeltsAttempts(user.id, { testSlug: slug, limit: 20 }),
      readLatestTestResults(user.id, slug, 'practice'),
      readLatestTestResults(user.id, slug, 'mock'),
      listIeltsTestVocabForLearner({ slug, userId: user.id }),
    ])
  const results = { practice: practiceResults, mock: mockResults }

  if (!test) notFound()

  // D3: the skill to take next wears the pink ring and the one ink Go.
  const testSkills = IELTS_SKILLS.filter(skill =>
    test.sections.some(section => section.skill === skill)
  )
  const nextSkillIn = (mode: Mode) =>
    nextSkillOf(
      { id: test.id, skills: testSkills.map(skill => ({ skill })) },
      bandsFromAttempts(
        test.id,
        attempts.filter(attempt => attempt.mode === mode)
      )
    )
  // The way to the result board, once the mode has a result to show.
  const overallIn = (mode: Mode) => {
    const overall = overallOfResults(results[mode])

    return Object.keys(results[mode]).length
      ? {
          href: ieltsBoardHref(slug, mode),
          value: overall !== null ? overall.toFixed(1) : '-',
        }
      : null
  }
  const breadcrumb = [
    { href: '/ielts', label: messages.common.modules.ielts.title },
    { label: test.title },
  ]
  // Track and target in one quiet line (they were two badges).
  const trackLine = [
    t.tracks[test.track],
    format(t.testPage.target, { band: test.targetBand }),
    test.description || null,
  ]
    .filter(Boolean)
    .join(' · ')

  return (
    <PageShell
      topbar={
        <AppTopbar
          activeHref="/ielts"
          page={{
            breadcrumb,
            module: 'ielts',
            subtitle: trackLine,
            title: test.title,
          }}
          subtitle={t.shell.subtitle}
        />
      }
    >
      <ExamSheet>
        {/* Kept calm: header, the skills, then the words. Editing lives in
            /admin/ielts, the test's journey on the IELTS home. */}
        <PageHeader
          breadcrumb={{
            items: breadcrumb,
            label: messages.common.journey.breadcrumb,
          }}
          icon={<GraduationCap />}
          iconClassName="bg-pastel-peach text-accent-orange"
          inTopbar
          subtitle={trackLine}
          title={test.title}
          titleClassName="wrap-break-word"
        />

        <TestLaunchers
          nextSkill={{
            practice: nextSkillIn('practice'),
            mock: nextSkillIn('mock'),
          }}
          overall={{
            practice: overallIn('practice'),
            mock: overallIn('mock'),
          }}
          skills={IELTS_SKILLS.flatMap(skill => {
            const parts = test.sections
              .filter(section => section.skill === skill)
              .sort((left, right) => left.order - right.order)
            const partText =
              skill === 'listening' ? t.parts.part : t.parts.passage
            const audioMissing =
              skill === 'listening' &&
              parts.some(section => !section.listening?.audio?.url)

            if (!parts.length) return []

            // Straight to this skill's review; the board with every skill
            // is behind the Overall link.
            const latestOf = (last: IeltsSkillResult | undefined) =>
              last
                ? {
                    href: `/ielts/attempts/${last.attemptId}`,
                    label:
                      last.band !== null
                        ? format(t.testPage.latestBand, {
                            band: last.band.toFixed(1),
                          })
                        : last.raw !== null
                          ? `${last.raw}/${last.total}`
                          : t.testPage.view,
                  }
                : null
            // Every part of the skill, done or not: right answers out of
            // the part's questions, or for Writing the task's band. No
            // value while the part is untouched or the task not graded.
            const partsOf = (last: IeltsSkillResult | undefined) =>
              parts.map(section => {
                if (skill === 'writing') {
                  const task = section.writing?.task ?? section.order
                  const band =
                    last?.tasks.find(item => item.task === task)?.band ?? null

                  return {
                    label: format(t.parts.task, { part: task }),
                    part: task,
                    value: band !== null ? band.toFixed(1) : null,
                  }
                }

                const score = last?.parts.find(
                  item => item.part === section.order
                )

                return {
                  label: format(partText, { part: section.order }),
                  part: section.order,
                  value:
                    score && score.answered > 0
                      ? `${score.raw}/${score.total}`
                      : null,
                }
              })

            return [
              {
                meta: {
                  practice: plural(
                    t.testPage.sectionCount[skill],
                    parts.length
                  ),
                  mock:
                    skill === 'listening'
                      ? t.testPage.audioOnce
                      : format(t.testPage.minutes, {
                          minutes:
                            (skill === 'reading'
                              ? IELTS_TIMERS.readingSkill
                              : IELTS_TIMERS.writingSkill) / 60,
                        }),
                },
                latest: {
                  practice: latestOf(results.practice[skill]),
                  mock: latestOf(results.mock[skill]),
                },
                mockBlockedReason: audioMissing ? t.testPage.mockBlocked : null,
                parts: {
                  practice: partsOf(results.practice[skill]),
                  mock: partsOf(results.mock[skill]),
                },
                skill,
                slug,
                title: t.skills[skill],
              },
            ]
          })}
        />

        <TestVocabPanel entries={vocab} />
      </ExamSheet>
    </PageShell>
  )
}

import { GraduationCap } from 'lucide-react'
import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'

import { AppTopbar } from '@/components/common/AppTopbar'
import { PageHeader } from '@/components/common/PageHeader'
import { PageShell } from '@/components/common/PageShell'
import { TestResultBoard } from '@/components/ielts/review/TestResultBoard'
import { ExamSheet } from '@/components/ielts/ui'
import { hasMongoDbUri } from '@/constants/environments'
import { getMessages } from '@/i18n/server'
import { requirePageUser } from '@/lib/auth/currentUser'
import { connectDatabase } from '@/lib/db/connectDatabase'
import { readLatestTestResults } from '@/modules/ielts/attempts/attemptQueries'
import { IELTS_SKILLS } from '@/modules/ielts/constants'
import { readPublishedIeltsTest } from '@/modules/ielts/tests/testReaders'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

export async function generateMetadata(): Promise<Metadata> {
  const t = await getMessages()

  return { title: t.ielts.meta.resultTitle }
}

interface Props {
  params: Promise<{ slug: string }>
  searchParams: Promise<{ mode?: string | string[] }>
}

/**
 * A test's result board: the overall band and the learner's latest result
 * per skill, for one mode (`?mode=mock`, else practice: the two never mix).
 * Every submit and the test page's Overall link land here; a card opens
 * that skill's full review.
 */
export default async function IeltsTestResultPage({
  params,
  searchParams,
}: Props) {
  const [{ slug }, query, t] = await Promise.all([
    params,
    searchParams,
    getMessages(),
  ])
  const mode = query.mode === 'mock' ? 'mock' : 'practice'

  if (!hasMongoDbUri() || !/^[a-z0-9-]{1,80}$/.test(slug)) notFound()

  const [user] = await Promise.all([requirePageUser(), connectDatabase()])
  const [test, results] = await Promise.all([
    readPublishedIeltsTest(slug),
    readLatestTestResults(user.id, slug, mode),
  ])

  // An archived test has no board, but its old reviews still open.
  if (!test) {
    const latest = IELTS_SKILLS.flatMap(skill => results[skill] ?? [])[0]

    if (latest) redirect(`/ielts/attempts/${latest.attemptId}`)

    notFound()
  }

  const breadcrumb = [
    { href: '/ielts', label: t.common.modules.ielts.title },
    { href: `/ielts/${slug}`, label: test.title },
    { label: t.ielts.testResult.heading },
  ]
  // Which results these are: "Practice · IELTS 16 Test 4".
  const subtitle = [t.ielts.modes[mode], test.title].join(' · ')

  return (
    <PageShell
      topbar={
        <AppTopbar
          activeHref="/ielts"
          page={{
            breadcrumb,
            module: 'ielts',
            subtitle,
            title: t.ielts.testResult.heading,
          }}
          subtitle={t.ielts.shell.subtitle}
        />
      }
    >
      <ExamSheet>
        <PageHeader
          breadcrumb={{ items: breadcrumb, label: t.common.journey.breadcrumb }}
          icon={<GraduationCap />}
          iconClassName="bg-pastel-peach text-accent-orange"
          inTopbar
          subtitle={subtitle}
          title={t.ielts.testResult.heading}
          titleClassName="wrap-break-word"
        />
        <TestResultBoard
          messages={t}
          mode={mode}
          results={results}
          skills={IELTS_SKILLS.filter(skill =>
            test.sections.some(section => section.skill === skill)
          )}
          slug={slug}
          targetBand={test.targetBand}
        />
        <Link
          className="soft-press hover-pop text-ink-soft hover:text-ink rounded-control inline-flex min-h-11 items-center justify-self-center px-3 text-sm font-medium"
          href={`/ielts/${slug}`}
        >
          {t.ielts.result.backToTest}
        </Link>
      </ExamSheet>
    </PageShell>
  )
}

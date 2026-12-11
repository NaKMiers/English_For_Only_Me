import { Headphones } from 'lucide-react'
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'

import { AppTopbar } from '@/components/common/AppTopbar'
import { PageShell } from '@/components/common/PageShell'
import { PageHeader } from '@/components/common/PageHeader'
import { TopicLessonBrowser } from '@/components/dictation/browse/TopicLessonBrowser'
import {
  pickTopicNextVideo,
  TopicJourney,
} from '@/components/dictation/browse/TopicJourney'
import { getSiteUrl, hasMongoDbUri } from '@/constants/environments'
import { format } from '@/i18n/format'
import { getMessages } from '@/i18n/server'
import { getOptionalUser, requirePageUser } from '@/lib/auth/currentUser'
import { connectDatabase } from '@/lib/db/connectDatabase'
import { toBrowseItem } from '@/modules/dictation/content/browseItem'
import { getCachedTopicCatalog } from '@/modules/dictation/content/catalogReaders'
import { listFavoriteVideoIds } from '@/modules/dictation/content/favoriteRepository'
import {
  getCompletionCountsForUser,
  getInProgressVideoIdsForUser,
} from '@/modules/dictation/content/progressRepository'
import { buildSectionGroups } from '@/modules/dictation/content/sectionGroups'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

interface PageProps {
  params: Promise<{ topicSlug: string }>
}

export async function generateMetadata({
  params,
}: PageProps): Promise<Metadata> {
  const { topicSlug } = await params
  const t = await getMessages()

  if (!hasMongoDbUri()) return { title: topicSlug }

  // Shared with the page body through React cache(): one cache read each.
  const [catalog, user] = await Promise.all([
    getCachedTopicCatalog(topicSlug),
    getOptionalUser(),
  ])
  const topic = catalog?.topic

  // A hidden topic's title and description stay admin-only too.
  if (!topic || (!topic.isPublic && user?.role !== 'admin'))
    return { title: t.dictation.topic.notFound }

  const description =
    topic.description ??
    format(t.dictation.topic.metaDescription, { title: topic.title })
  const url = `${getSiteUrl()}/dictation/${topic.slug}`

  return {
    title: topic.title,
    description,
    alternates: { canonical: url },
    openGraph: {
      title: topic.title,
      description,
      url,
      images: topic.thumbnailUrl ? [topic.thumbnailUrl] : undefined,
    },
  }
}

export default async function TopicPage({ params }: PageProps) {
  const { topicSlug } = await params

  if (!hasMongoDbUri()) notFound()

  // The catalog (topic, sections, videos) is one cached read. The connection
  // opens alongside it for what the cache cannot serve: the learner's own
  // rows. Search and filters run in the browser over the whole catalog.
  const [catalog, user] = await Promise.all([
    getCachedTopicCatalog(topicSlug),
    requirePageUser(),
    connectDatabase(),
  ])

  // A hidden topic is admin-only: learners get the same 404 as a wrong slug.
  if (!catalog || (!catalog.topic.isPublic && user.role !== 'admin')) notFound()

  const { topic } = catalog

  const [favoritedIds, completionCounts, inProgressSet] = await Promise.all([
    listFavoriteVideoIds(user.id),
    getCompletionCountsForUser(user.id),
    getInProgressVideoIdsForUser(user.id),
  ])
  const favoritedSet = new Set(favoritedIds)
  const t = await getMessages()
  const labels = t.dictation.browse
  const groups = buildSectionGroups(
    catalog.sections.map(section => ({ id: section.id, title: section.title })),
    catalog.videos.map(video => ({
      ...toBrowseItem(video, { completionCounts, favoritedSet, inProgressSet }),
      sectionId: video.sectionId,
    }))
  )
  const next = pickTopicNextVideo(groups)
  const breadcrumb = [
    { href: '/dictation', label: labels.allTopics },
    { label: topic.title },
  ]

  return (
    <PageShell
      topbar={
        <AppTopbar
          activeHref="/dictation"
          page={{
            breadcrumb,
            module: 'dictation',
            subtitle: topic.description || undefined,
            title: topic.title,
          }}
          subtitle={t.dictation.meta.browseSubtitle}
        />
      }
    >
      <section className="grid gap-5 px-4 pb-6 md:pr-6 md:pl-0">
        <PageHeader
          breadcrumb={{ items: breadcrumb, label: t.common.journey.breadcrumb }}
          icon={<Headphones />}
          iconClassName="bg-pastel-sky text-accent-blue"
          inTopbar
          subtitle={topic.description || undefined}
          title={topic.title}
        />

        <TopicJourney
          // A single section shows without a toggle: Continue just scrolls.
          folded={groups.length > 1}
          groups={groups}
          journey={t.common.journey}
          labels={t.dictation.topicJourney}
          // The lesson browser below owns the Continue float: it hides it
          // while a filter shows a flat list that may not hold that card.
          next={null}
          thumbnailUrl={topic.thumbnailUrl ?? null}
          title={topic.title}
        />

        <TopicLessonBrowser
          continueLabel={t.common.journey.continue}
          folded={groups.length > 1}
          groups={groups}
          labels={labels}
          next={
            next ? { groupKey: next.groupKey, videoId: next.video.id } : null
          }
        />
      </section>
    </PageShell>
  )
}

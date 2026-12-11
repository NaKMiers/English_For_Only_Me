import { Headphones, Upload } from 'lucide-react'
import type { Metadata } from 'next'

import { AppTopbar } from '@/components/common/AppTopbar'
import { PageHeader } from '@/components/common/PageHeader'
import { PageShell } from '@/components/common/PageShell'
import { AdminCreateTopicForm } from '@/components/dictation/admin/AdminCreateTopicForm'
import {
  type AdminSectionVideo,
  type AdminTopicData,
} from '@/components/dictation/admin/AdminTopicCard'
import { AdminTopicList } from '@/components/dictation/admin/AdminTopicList'
import {
  AdminTrashPanel,
  type AdminTrashVideo,
} from '@/components/dictation/admin/AdminTrashPanel'
import { AdminUnassignedPanel } from '@/components/dictation/admin/AdminUnassignedPanel'
import {
  VideoAssignTable,
  type AdminVideoRow,
} from '@/components/dictation/admin/VideoAssignTable'
import { ActionButton } from '@/components/ui/ActionButton'
import { hasMongoDbUri } from '@/constants/environments'
import { format } from '@/i18n/format'
import { getMessages } from '@/i18n/server'
import { connectDatabase } from '@/lib/db/connectDatabase'
import { getDictationMediaKind } from '@/modules/dictation/mediaKind'
import {
  buildAdminTopicBoard,
  toAdminSectionVideo,
} from '@/modules/dictation/content/adminTopicBoard'
import {
  listAllSections,
  listArchivedVideos,
  listManageableVideos,
  listTopics,
} from '@/modules/dictation/content/contentRepository'
import type {
  DictationSectionApiRecord,
  DictationTopicApiRecord,
  DictationVideoApiRecord,
} from '@/modules/dictation/types'

export async function generateMetadata(): Promise<Metadata> {
  const t = await getMessages()

  return { title: t.admin.dictationPage.metaTitle }
}

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

function placementOf(
  video: DictationVideoApiRecord,
  topicTitle: Map<string, string>,
  sectionTitle: Map<string, string>,
  template: string
) {
  const topic = video.topicId ? topicTitle.get(video.topicId) : undefined
  if (!topic) return null

  const section = video.sectionId ? sectionTitle.get(video.sectionId) : null
  return section ? format(template, { topic, section }) : topic
}

/**
 * The topic board, from flat queries grouped in memory (not two per topic).
 * Every manageable video is either filed under a topic or in the no-topic pool.
 */
function buildBoard(
  topicRows: DictationTopicApiRecord[],
  sections: DictationSectionApiRecord[],
  videos: DictationVideoApiRecord[]
) {
  return {
    topics: buildAdminTopicBoard({
      sections,
      topics: topicRows,
      videos: videos.filter(video => video.topicId),
    }),
    unassigned: videos.filter(video => !video.topicId).map(toAdminSectionVideo),
  }
}

/**
 * The single dictation admin page: organize topics and sections, search,
 * filter, sort and bulk-assign videos, import new ones and empty the trash.
 * With no filter in use it shows the topic board; any search, filter or sort
 * (all in the browser, never in the URL) swaps the board for the matching
 * videos.
 */
export default async function AdminDictationPage() {
  const t = await getMessages()

  let topics: AdminTopicData[] = []
  let unassigned: AdminSectionVideo[] = []
  let rows: AdminVideoRow[] = []
  let topicOptions: Array<{ id: string; title: string }> = []
  let sectionOptions: Array<{ id: string; topicId: string; title: string }> = []
  let trash: AdminTrashVideo[] = []

  if (hasMongoDbUri()) {
    await connectDatabase()
    const [topicRows, sections, archived, videos] = await Promise.all([
      listTopics(),
      listAllSections(),
      listArchivedVideos(),
      listManageableVideos(),
    ])

    const topicTitle = new Map(topicRows.map(t => [t.id, t.title]))
    const sectionTitle = new Map(sections.map(s => [s.id, s.title]))

    trash = archived.map(video => ({
      id: video.id,
      placement: placementOf(
        video,
        topicTitle,
        sectionTitle,
        t.admin.table.placement
      ),
      thumbnailUrl: video.thumbnailUrl,
      title: video.title,
      youtubeVideoId: video.youtubeVideoId,
      mediaKind: getDictationMediaKind(video),
    }))

    ;({ topics, unassigned } = buildBoard(topicRows, sections, videos))
    topicOptions = topicRows.map(t => ({ id: t.id, title: t.title }))
    sectionOptions = sections.map(s => ({
      id: s.id,
      topicId: s.topicId,
      title: s.title,
    }))
    rows = videos.map(video => ({
      id: video.id,
      title: video.title,
      channelTitle: video.channelTitle,
      level: video.level,
      status: video.status,
      createdAt: new Date(video.createdAt).getTime(),
      durationSeconds: video.durationSeconds,
      topicId: video.topicId,
      sectionId: video.sectionId,
      topicTitle: video.topicId
        ? (topicTitle.get(video.topicId) ?? null)
        : null,
      sectionTitle: video.sectionId
        ? (sectionTitle.get(video.sectionId) ?? null)
        : null,
      thumbnailUrl: video.thumbnailUrl,
      youtubeVideoId: video.youtubeVideoId,
      mediaKind: getDictationMediaKind(video),
      order: video.order,
    }))
  }

  return (
    <PageShell topbar={<AppTopbar subtitle={t.admin.shell.dictation} />}>
      <section className="grid gap-5 px-4 pb-6 md:pr-6 md:pl-0">
        <header className="grid gap-4">
          <PageHeader
            actions={
              <ActionButton
                href="/admin/dictation/import"
                tone="ink"
                icon={<Upload aria-hidden="true" />}
              >
                {t.admin.dictationPage.importVideo}
              </ActionButton>
            }
            breadcrumb={{
              items: [
                { href: '/admin', label: t.admin.dashboard.title },
                { label: t.admin.dictationPage.title },
              ],
              label: t.common.journey.breadcrumb,
            }}
            icon={<Headphones />}
            iconClassName="bg-pastel-sky text-accent-blue"
            title={t.admin.dictationPage.title}
          />
        </header>

        <VideoAssignTable
          videos={rows}
          topics={topicOptions}
          sections={sectionOptions}
          board={
            <div className="grid gap-5">
              <AdminCreateTopicForm />

              <AdminUnassignedPanel videos={unassigned} />

              {topics.length === 0 ? (
                <p className="text-ink-soft text-sm">
                  {t.admin.dictationPage.noTopics}
                </p>
              ) : (
                <AdminTopicList topics={topics} />
              )}
            </div>
          }
        />

        <AdminTrashPanel videos={trash} />
      </section>
    </PageShell>
  )
}

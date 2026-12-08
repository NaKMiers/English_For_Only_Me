import { ChevronDown } from 'lucide-react'

import { DictationVideoThumbnail } from '@/components/dictation/DictationVideoThumbnail'
import { PageTag } from '@/components/ui/PageTag'
import { getMessages } from '@/i18n/server'

import { AdminTrashVideoMenu } from './AdminTrashVideoMenu'
import type { DictationMediaKind } from '@/modules/dictation/types'

export interface AdminTrashVideo {
  id: string
  /** Where the video goes back to on restore, e.g. "Travel · Airports". */
  placement: string | null
  thumbnailUrl: string | null
  title: string
  youtubeVideoId: string | null
  mediaKind: DictationMediaKind
}

/**
 * Soft-deleted videos, shown under both views of /admin/dictation. Restore puts
 * a video back in its old topic and section (archiving never clears them);
 * Delete permanently removes it with its transcripts and practice data.
 */
export async function AdminTrashPanel({
  videos,
}: {
  videos: AdminTrashVideo[]
}) {
  if (videos.length === 0) return null

  const t = await getMessages()

  return (
    <details className="group border-line bg-surface rounded-panel border">
      <summary className="soft-press hover:bg-tint rounded-panel flex w-full cursor-pointer list-none items-center gap-2 p-4 transition-colors [&::-webkit-details-marker]:hidden">
        <ChevronDown
          aria-hidden="true"
          className="size-5 transition-transform group-open:rotate-180"
        />
        <span className="font-sans text-base font-semibold">
          {t.admin.trash.title}
        </span>
        <PageTag tone="pale">{videos.length}</PageTag>
      </summary>

      <p className="text-ink-soft px-4 text-xs">{t.admin.trash.hint}</p>

      <ul className="grid gap-2 p-4 pt-3">
        {videos.map(video => (
          <li
            key={video.id}
            className="border-line bg-tint rounded-control flex min-w-0 items-center gap-3 border p-2"
          >
            {video.mediaKind !== 'audio' && (
              <DictationVideoThumbnail
                title={video.title}
                mediaKind={video.mediaKind}
                thumbnailUrl={video.thumbnailUrl}
                youtubeVideoId={video.youtubeVideoId}
                sizes="96px"
                className="rounded-tag w-20 shrink-0 opacity-70 grayscale sm:w-24"
              />
            )}
            <span className="grid min-w-0 flex-1 gap-0.5">
              <span className="truncate font-sans text-sm font-semibold">
                {video.title}
              </span>
              <span className="text-ink-soft truncate text-xs font-normal">
                {video.placement ?? t.admin.trash.noTopic}
              </span>
            </span>
            <AdminTrashVideoMenu
              id={video.id}
              title={video.title}
            />
          </li>
        ))}
      </ul>
    </details>
  )
}

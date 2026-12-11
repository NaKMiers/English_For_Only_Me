import { Check, Headphones, Video } from 'lucide-react'
import Link from 'next/link'

import { CompletionBadge } from '@/components/dictation/CompletionBadge'
import { DictationVideoThumbnail } from '@/components/dictation/DictationVideoThumbnail'
import { PageTag } from '@/components/ui/PageTag'
import { format, plural } from '@/i18n/format'
import type { Messages } from '@/i18n/messages'
import { en } from '@/i18n/messages/en'
import { cn } from '@/lib/utils'

import { AudioCardBand } from './AudioCardBand'
import { FavoriteButton } from './FavoriteButton'
import type { DictationMediaKind } from '@/modules/dictation/types'

// No directive on purpose: server pages render these cards directly (only the
// FavoriteButton hydrates), and BrowseVideoListClient renders the same markup
// in the browser for lists that start closed. Keep it client-safe: no
// server-only imports. Above-the-fold cards get a high fetch priority.
// For the same reason the card text arrives as `labels` (from the page's
// `getMessages()`) instead of a hook.
const PRIORITY_CARD_COUNT = 4

const GRID_CLASS_NAME =
  'motion-stagger grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5'

export type BrowseCardLabels = Messages['dictation']['browse']['card']

/** DOM id of a video card's link: the topic page's Continue scrolls to it. */
export function videoCardId(videoId: string) {
  return `video-card-${videoId}`
}

export interface BrowseVideoItem {
  id: string
  title: string
  /** Series label ("Cam 21 - Test 1 - Part 1"): the card's heading when set. */
  label?: string | null
  /** Practice sentences in the lesson; hidden when 0. */
  sentenceCount?: number
  level: string | null
  practiceHref: string | null
  favorited: boolean
  completions: number
  inProgress: boolean
  thumbnailUrl: string | null
  youtubeVideoId: string | null
  mediaKind: DictationMediaKind
}

/**
 * A labelled lesson reads like the source site: the series label is the
 * heading and the lesson's own name sits under it. Without a label the name
 * is the heading.
 */
function CardTitle({ video }: { video: BrowseVideoItem }) {
  if (!video.label)
    return (
      <span className="pointer-events-none line-clamp-2 min-h-[2.5em] min-w-0 px-1 font-sans text-sm leading-tight font-medium">
        {video.title}
      </span>
    )

  return (
    <span className="pointer-events-none grid min-w-0 gap-0.5 px-1">
      <span className="line-clamp-2 font-sans text-sm leading-tight font-semibold">
        {video.label}
      </span>
      <span className="text-ink-soft line-clamp-2 min-h-[2.5em] text-xs leading-tight">
        {video.title}
      </span>
    </span>
  )
}

function VideoCard({
  video,
  isNext,
  labels,
  priority,
  className,
}: {
  video: BrowseVideoItem
  /** The topic's next video: ringed in the "you are here" pink. */
  isNext: boolean
  labels: BrowseCardLabels
  priority: boolean
  className?: string
}) {
  const isAudio = video.mediaKind === 'audio'
  const favorite = (
    <FavoriteButton
      videoId={video.id}
      initialFavorited={video.favorited}
    />
  )

  return (
    <li
      className={cn(
        'border-line bg-surface rounded-panel relative grid min-w-0 content-start gap-1.5 border p-1.5',
        video.practiceHref &&
          'hover:bg-tint-soft focus-within:bg-tint-soft hover-pop cursor-pointer',
        isNext && 'ring-brand/40 ring-2',
        className
      )}
    >
      {video.practiceHref && (
        <Link
          href={video.practiceHref}
          aria-label={format(labels.practiceVideo, {
            title: video.label ? `${video.label}: ${video.title}` : video.title,
          })}
          className="absolute inset-0 z-0"
          id={videoCardId(video.id)}
        />
      )}
      {isAudio ? (
        // Audio lessons have no picture: a band in the level's colour with
        // the lesson's own waveform tells the many audio cards apart.
        <>
          <AudioCardBand
            done={video.completions > 0 && !video.inProgress}
            id={video.id}
            level={video.level}
            trailing={favorite}
          />
          <CardTitle video={video} />
        </>
      ) : (
        <>
          <div className="pointer-events-none relative">
            <DictationVideoThumbnail
              title={video.title}
              mediaKind={video.mediaKind}
              thumbnailUrl={video.thumbnailUrl}
              youtubeVideoId={video.youtubeVideoId}
              sizes="(min-width: 1280px) 18vw, (min-width: 1024px) 22vw, (min-width: 640px) 33vw, 50vw"
              priority={priority}
              className="w-full"
            />
            <span className="pointer-events-auto absolute top-1 right-1 z-10">
              {favorite}
            </span>
          </div>
          <CardTitle video={video} />
        </>
      )}
      <div className="pointer-events-none flex min-w-0 flex-wrap items-center gap-1 px-1 pb-0.5">
        {video.level && <PageTag tone="sky">{video.level}</PageTag>}
        <CompletionBadge completions={video.completions} />
        {video.sentenceCount ? (
          <span className="text-ink-soft text-xs tabular-nums">
            {plural(labels.sentences, video.sentenceCount)}
          </span>
        ) : null}
        {video.practiceHref ? (
          // The card is the link; only the state shows here: a tick once
          // done (the medal above counts repeats).
          video.completions > 0 && !video.inProgress ? (
            <Check
              aria-label={labels.completed}
              className="text-lesson-correct ml-auto size-4"
            />
          ) : null
        ) : (
          <span className="text-ink-soft ml-auto text-xs">
            {labels.noTranscript}
          </span>
        )}
      </div>
    </li>
  )
}

export function BrowseVideoList({
  videos,
  id,
  emptyLabel,
  className,
  labels = en.dictation.browse.card,
  priorityCount = PRIORITY_CARD_COUNT,
  layout = 'grid',
  nextId = null,
}: {
  videos: BrowseVideoItem[]
  id?: string
  emptyLabel?: string
  labels?: BrowseCardLabels
  className?: string
  /** Leading cards loaded eagerly; 0 for lists opened after load. */
  priorityCount?: number
  /** `grid` wraps; `rail` is one horizontally scrolling row (resume shelf). */
  layout?: 'grid' | 'rail'
  /** The topic's next video, ringed in pink. */
  nextId?: string | null
}) {
  if (videos.length === 0)
    return (
      <p
        id={id}
        className={cn('text-ink-soft p-2 text-sm', className)}
      >
        {emptyLabel ?? labels.empty}
      </p>
    )

  const videoItems = videos.filter(video => video.mediaKind !== 'audio')
  const audioItems = videos.filter(video => video.mediaKind === 'audio')
  // Videos first, then audio: the two kinds never share a row, so a short
  // audio card is not stretched to a video card's height.
  const ordered = [...videoItems, ...audioItems]
  const renderCard = (video: BrowseVideoItem, index: number) => (
    <VideoCard
      key={video.id}
      video={video}
      isNext={video.id === nextId}
      labels={labels}
      priority={index < priorityCount}
      className={
        layout === 'rail' ? 'w-52 shrink-0 snap-start sm:w-56' : undefined
      }
    />
  )

  if (layout === 'rail')
    return (
      <ul
        id={id}
        // items-start: each card keeps its own height in the row.
        className={cn(
          'flex snap-x items-start gap-3 overflow-x-auto pb-1',
          className
        )}
      >
        {ordered.map(renderCard)}
      </ul>
    )

  if (videoItems.length === 0 || audioItems.length === 0)
    return (
      <ul
        id={id}
        className={cn(GRID_CLASS_NAME, className)}
      >
        {ordered.map(renderCard)}
      </ul>
    )

  // Both kinds: two groups, each with a small heading and its own grid.
  return (
    <div
      id={id}
      className={cn('grid gap-4', className)}
    >
      {(
        [
          { icon: Video, items: videoItems, key: 'video', offset: 0 },
          {
            icon: Headphones,
            items: audioItems,
            key: 'audio',
            offset: videoItems.length,
          },
        ] as const
      ).map(group => (
        <section
          aria-label={
            group.key === 'video' ? labels.groupVideos : labels.groupAudio
          }
          className="grid gap-2"
          data-media-group={group.key}
          key={group.key}
        >
          <h3 className="text-ink-soft flex items-center gap-1.5 px-1 text-xs font-medium">
            <group.icon
              aria-hidden="true"
              className="size-3.5"
            />
            {group.key === 'video' ? labels.groupVideos : labels.groupAudio}
            <span className="tabular-nums">· {group.items.length}</span>
          </h3>
          <ul className={GRID_CLASS_NAME}>
            {group.items.map((video, index) =>
              renderCard(video, group.offset + index)
            )}
          </ul>
        </section>
      ))}
    </div>
  )
}

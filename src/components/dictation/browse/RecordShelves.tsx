import { Headphones, Music, Video } from 'lucide-react'
import Link from 'next/link'

import { format } from '@/i18n/format'
import type { Messages } from '@/i18n/messages'
import { cn } from '@/lib/utils'

import type { ShelvedTopic, TopicShelf } from './listeningJourney'
import { getTopicTileImageUrl } from './topicThumbnailUrl'

/** One topic as a record: what the shelves need to draw it. */
export interface RecordTopic {
  /** Video topic (true) or audio topic: the two get their own groups. */
  hasVideoMedia: boolean
  href: string
  id: string
  levelRange: string | null
  /** The "Uncategorized" bucket: a plain label, no thumbnail. */
  muted?: boolean
  thumbnailUrl: string | null
  title: string
  total: number
}

interface Props {
  labels: Messages['dictation']
  shelves: Record<TopicShelf, ShelvedTopic<RecordTopic>[]>
}

// Vinyl grooves: fixed illustration colours, the same in both themes.
const GROOVES =
  'repeating-radial-gradient(circle at center, #2a2027 0 1.5px, #171215 1.5px 3.5px)'
const GOLD_GROOVES =
  'repeating-radial-gradient(circle at center, #f2c14e 0 1.5px, #d49a12 1.5px 3.5px)'

/**
 * One topic as a vinyl record: the ring around it fills with the topic's
 * progress, gold once every video is done. Static: the caller wraps it in a
 * link when it should be clickable.
 */
export function RecordDisc({
  className,
  done,
  gold,
  image,
  initial,
  muted = false,
  total,
  turning = false,
}: {
  className?: string
  done: number
  gold: boolean
  image: string | null
  initial: string
  muted?: boolean
  total: number
  turning?: boolean
}) {
  const percent = total > 0 ? Math.round((done / total) * 100) : 0

  return (
    <span
      aria-hidden="true"
      className={cn(
        'grid size-36 place-items-center rounded-full p-[6px] shadow-sm transition-shadow group-hover:shadow-md sm:size-44',
        gold && 'ring-accent-orange/30 ring-4',
        className
      )}
      style={{
        background: `conic-gradient(${
          gold ? 'var(--accent-orange)' : 'var(--accent-blue)'
        } ${percent}%, var(--line) 0)`,
      }}
    >
      <span
        className={cn(
          'record-disc grid size-full place-items-center rounded-full',
          turning && 'record-turning'
        )}
        style={{ background: gold ? GOLD_GROOVES : GROOVES }}
      >
        <span
          className={cn(
            // The label takes two thirds of the record: less vinyl, a
            // bigger picture of the topic.
            'grid size-[68%] place-items-center overflow-hidden rounded-full border-2 font-sans text-lg font-medium',
            gold
              ? 'border-pastel-lemon bg-pastel-lemon text-accent-orange'
              : 'border-pastel-sky bg-pastel-sky text-accent-blue'
          )}
        >
          {image ? (
            // A plain lazy img, like the topic tiles: res.cloudinary.com
            // is not in images.remotePatterns.
            // eslint-disable-next-line @next/next/no-img-element
            <img
              alt=""
              className="size-full object-cover"
              decoding="async"
              height={128}
              loading="lazy"
              src={image}
              width={128}
            />
          ) : muted ? (
            <Music className="size-5" />
          ) : (
            initial
          )}
        </span>
      </span>
    </span>
  )
}

function Record({
  item,
  labels,
}: {
  item: ShelvedTopic<RecordTopic>
  labels: Messages['dictation']
}) {
  const t = labels.journey
  const { done, shelf, topic, total } = item
  const gold = shelf === 'gold'
  const image = topic.muted ? null : getTopicTileImageUrl(topic.thumbnailUrl)
  const initial = topic.title.trim().charAt(0).toUpperCase() || '?'

  return (
    <li className="min-w-0">
      <Link
        aria-label={format(t.recordLabel, { done, title: topic.title, total })}
        className="record-link soft-press hover-pop group hover:bg-surface/80 rounded-panel grid justify-items-center gap-2.5 p-2 text-center"
        href={topic.href}
      >
        <RecordDisc
          done={done}
          gold={gold}
          image={image}
          initial={initial}
          muted={topic.muted}
          total={total}
          turning={shelf === 'playing'}
        />
        <span className="grid w-full gap-0.5">
          <span className="line-clamp-2 font-sans text-base leading-snug font-medium">
            {topic.title}
          </span>
          <span className="text-ink-soft text-sm tabular-nums">
            {format(t.recordProgress, { done, total })}
            {topic.levelRange ? ` · ${topic.levelRange}` : ''}
          </span>
        </span>
      </Link>
    </li>
  )
}

/** Order of the one grid: started topics, then new ones, then gold ones. */
const SHELF_ORDER: TopicShelf[] = ['playing', 'new', 'gold']

const GRID_CLASS_NAME =
  'motion-stagger grid grid-cols-[repeat(auto-fill,minmax(10rem,1fr))] gap-x-3 gap-y-4 sm:grid-cols-[repeat(auto-fill,minmax(12rem,1fr))]'

/**
 * Every topic as a record: video topics in one group, audio topics in
 * another (a single grid when there is only one kind). Inside each group the
 * started ones come first (closest to gold first, their record turning),
 * then the new ones, then the gold records. Each record's ring fills as its
 * videos are done, so the page shows at a glance how much has been listened
 * to.
 */
export function RecordShelves({ labels, shelves }: Props) {
  const items = SHELF_ORDER.flatMap(key => shelves[key])
  const groups = [
    {
      icon: Video,
      items: items.filter(item => item.topic.hasVideoMedia),
      key: 'video',
      label: labels.browse.card.groupVideos,
    },
    {
      icon: Headphones,
      items: items.filter(item => !item.topic.hasVideoMedia),
      key: 'audio',
      label: labels.browse.card.groupAudio,
    },
  ].filter(group => group.items.length > 0)
  const renderList = (list: typeof items) => (
    <ul className={GRID_CLASS_NAME}>
      {list.map(item => (
        <Record
          item={item}
          key={item.topic.id}
          labels={labels}
        />
      ))}
    </ul>
  )

  if (groups.length < 2) return renderList(items)

  return (
    <div className="grid gap-5">
      {groups.map(group => (
        <section
          aria-labelledby={`record-group-${group.key}`}
          className="grid gap-2"
          data-record-group={group.key}
          key={group.key}
        >
          <h3
            className="text-ink-soft flex items-center gap-1.5 text-sm font-medium"
            id={`record-group-${group.key}`}
          >
            <group.icon
              aria-hidden="true"
              className="size-4"
            />
            {group.label}
            <span className="tabular-nums">· {group.items.length}</span>
          </h3>
          {renderList(group.items)}
        </section>
      ))}
    </div>
  )
}

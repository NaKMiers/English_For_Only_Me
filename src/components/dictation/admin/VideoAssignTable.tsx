'use client'

import {
  type ReactNode,
  useDeferredValue,
  useMemo,
  useState,
  useTransition,
} from 'react'

import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'
import { ActionButton } from '@/components/ui/ActionButton'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { format } from '@/i18n/format'
import { useMessages } from '@/i18n/client'
import { cn } from '@/lib/utils'
import {
  assignVideosAction,
  reorderVideosAction,
} from '@/modules/dictation/content/adminActions'
import {
  countActiveAdminFilters,
  countAdminVideoFacets,
  EMPTY_ADMIN_VIDEO_FILTER,
  filterAdminVideos,
} from '@/modules/dictation/content/adminVideoFilter'
import type { DictationLevel } from '@/modules/dictation/levels'
import { DICTATION_LEVELS } from '@/modules/dictation/levels'
import type { DictationVideoStatus } from '@/modules/dictation/types'

import { AdminVideoRow } from './AdminVideoRow'
import { VideoFilterBar } from './VideoFilterBar'
import type { DictationMediaKind } from '@/modules/dictation/types'

export interface AdminVideoRow {
  id: string
  title: string
  channelTitle: string | null
  level: string | null
  topicId: string | null
  topicTitle: string | null
  sectionId: string | null
  sectionTitle: string | null
  status: DictationVideoStatus
  /** Epoch milliseconds. */
  createdAt: number
  durationSeconds: number | null
  thumbnailUrl: string | null
  youtubeVideoId: string | null
  mediaKind: DictationMediaKind
  order: number
}

interface Props {
  videos: AdminVideoRow[]
  topics: Array<{ id: string; title: string }>
  sections: Array<{ id: string; topicId: string; title: string }>
  /**
   * Shown in place of the flat list while no search, filter or sort is in
   * use (the topic board). Any filter swaps it for the matching videos.
   */
  board?: ReactNode
}

const VIDEO_ORDER_MIME = 'application/x-efom-admin-video-order'

/**
 * Search, filter, sort and bulk-assign for every manageable video. With a
 * `board`, an idle filter shows the board and any filter shows the flat list.
 * The assign and reorder actions revalidate this page, so their responses carry
 * the fresh rows; there is no client router.refresh() after them.
 */
export function VideoAssignTable({ videos, topics, sections, board }: Props) {
  const t = useMessages()
  const [pending, startTransition] = useTransition()
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [topicId, setTopicId] = useState('')
  const [sectionId, setSectionId] = useState('')
  const [level, setLevel] = useState('')
  // Search, filters and sort are plain browser state: never a request and
  // never the URL (writing it on every keystroke made typing lag).
  const [filter, setFilter] = useState(EMPTY_ADMIN_VIDEO_FILTER)
  // The field updates at once; the long list follows a beat later.
  const listFilter = useDeferredValue(filter)
  const [orderedVideoIds, setOrderedVideoIds] = useState(() =>
    videos.map(video => video.id)
  )

  const orderedVideos = useMemo(() => {
    const byId = new Map(videos.map(video => [video.id, video]))
    const ordered = orderedVideoIds.flatMap(id => {
      const video = byId.get(id)
      return video ? [video] : []
    })
    const orderedSet = new Set(ordered.map(video => video.id))
    const missing = videos.filter(video => !orderedSet.has(video.id))

    return [...ordered, ...missing]
  }, [videos, orderedVideoIds])

  const topicSections = useMemo(
    () => sections.filter(s => s.topicId === topicId),
    [sections, topicId]
  )
  const levelItems = useMemo(
    () => [
      { value: '', label: t.admin.table.noLevel },
      ...DICTATION_LEVELS.map(level => ({ value: level, label: level })),
    ],
    [t]
  )
  const topicItems = useMemo(
    () => [
      { value: '', label: t.admin.table.noTopic },
      ...topics.map(topic => ({ value: topic.id, label: topic.title })),
    ],
    [topics, t]
  )
  const sectionItems = useMemo(
    () => [
      { value: '', label: t.admin.table.noSection },
      ...topicSections.map(section => ({
        value: section.id,
        label: section.title,
      })),
    ],
    [topicSections, t]
  )

  const visibleVideos = useMemo(
    () => filterAdminVideos(orderedVideos, listFilter),
    [orderedVideos, listFilter]
  )
  const facetCounts = useMemo(
    () => countAdminVideoFacets(videos, listFilter),
    [videos, listFilter]
  )
  const visibleIds = visibleVideos.map(video => video.id)
  const selectedShown = visibleIds.filter(id => selected.has(id)).length
  const selectedHidden = selected.size - selectedShown
  // Dragging only means something in the saved (custom) order.
  const canReorder = listFilter.sort === 'order'
  const showBoard =
    board !== undefined &&
    canReorder &&
    countActiveAdminFilters(listFilter) === 0

  function toggleAllShown(checked: boolean) {
    setSelected(prev => {
      const next = new Set(prev)
      for (const id of visibleIds)
        if (checked) next.add(id)
        else next.delete(id)
      return next
    })
  }

  function toggle(id: string) {
    setSelected(prev => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  function apply() {
    if (selected.size === 0) return

    startTransition(async () => {
      await assignVideosAction({
        videoIds: [...selected],
        topicId: topicId || null,
        sectionId: sectionId || null,
        level: (level || null) as DictationLevel | null,
      })
      setSelected(new Set())
    })
  }

  function reorder(
    draggedId: string,
    targetId: string,
    placement: 'before' | 'after'
  ) {
    if (draggedId === targetId) return

    const current = orderedVideos.map(video => video.id)
    const without = current.filter(id => id !== draggedId)
    const targetIndex = without.indexOf(targetId)
    if (targetIndex === -1) return

    const insertIndex = placement === 'after' ? targetIndex + 1 : targetIndex
    const next = [...without]
    next.splice(insertIndex, 0, draggedId)
    setOrderedVideoIds(next)

    startTransition(async () => {
      await reorderVideosAction(next)
    })
  }

  return (
    <div className="grid gap-3">
      <VideoFilterBar
        counts={facetCounts}
        filter={filter}
        onChange={setFilter}
        sections={sections}
        shown={visibleVideos.length}
        topics={topics}
        total={videos.length}
      />

      {showBoard ? board : null}
      {board !== undefined && !showBoard ? (
        <p className="text-ink-soft text-xs font-normal">
          {t.admin.table.filteredResults}
        </p>
      ) : null}
      {showBoard ? null : (
        <>
          <div
            className={cn(
              'border-line rounded-panel grid gap-2 border px-3 py-2',
              selected.size ? 'bg-tint-soft' : 'bg-tint'
            )}
          >
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <Label className="flex min-h-9 cursor-pointer items-center gap-2 font-sans text-sm font-semibold">
                <Checkbox
                  checked={
                    selectedShown > 0 && selectedShown === visibleIds.length
                  }
                  disabled={visibleIds.length === 0}
                  indeterminate={
                    selectedShown > 0 && selectedShown < visibleIds.length
                  }
                  onCheckedChange={checked => toggleAllShown(checked)}
                />
                {selected.size
                  ? format(t.admin.table.selected, { count: selected.size })
                  : format(t.admin.table.selectAll, {
                      count: visibleIds.length,
                    })}
              </Label>
              {selectedHidden ? (
                <span className="text-ink-soft text-xs font-normal">
                  {format(t.admin.table.hiddenByFilters, {
                    count: selectedHidden,
                  })}
                </span>
              ) : null}
              {selected.size ? (
                <Button
                  className="text-brand ml-auto h-7 px-1 font-sans text-xs font-semibold"
                  onClick={() => setSelected(new Set())}
                  type="button"
                  variant="link"
                >
                  {t.admin.table.clearSelection}
                </Button>
              ) : (
                <span className="text-ink-soft text-xs font-normal">
                  {t.admin.table.thenSet}
                </span>
              )}
            </div>

            {selected.size ? (
              <div className="flex flex-wrap items-center gap-2">
                <Select
                  value={topicId}
                  items={topicItems}
                  onValueChange={value => {
                    setTopicId(value ?? '')
                    setSectionId('')
                  }}
                >
                  <SelectTrigger
                    size="sm"
                    aria-label={t.admin.table.topic}
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {topicItems.map(item => (
                      <SelectItem
                        key={item.value}
                        value={item.value}
                      >
                        {item.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Select
                  value={sectionId}
                  items={sectionItems}
                  onValueChange={value => setSectionId(value ?? '')}
                  disabled={!topicId}
                >
                  <SelectTrigger
                    size="sm"
                    aria-label={t.admin.table.section}
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {sectionItems.map(item => (
                      <SelectItem
                        key={item.value}
                        value={item.value}
                      >
                        {item.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Select
                  value={level}
                  items={levelItems}
                  onValueChange={value => setLevel(value ?? '')}
                >
                  <SelectTrigger
                    size="sm"
                    aria-label={t.admin.table.level}
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {levelItems.map(item => (
                      <SelectItem
                        key={item.value}
                        value={item.value}
                      >
                        {item.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <ActionButton
                  type="button"
                  tone="ink"
                  onClick={apply}
                  disabled={pending}
                  className="min-h-9 border max-sm:flex-1"
                >
                  {pending
                    ? t.admin.table.applying
                    : format(t.admin.table.applyTo, { count: selected.size })}
                </ActionButton>
              </div>
            ) : null}
          </div>

          {canReorder ? null : (
            <p className="text-ink-soft text-xs font-normal">
              {t.admin.table.reorderCustomOnly}
            </p>
          )}

          <ul className="grid gap-1">
            {visibleVideos.length === 0 ? (
              <li className="border-line/40 rounded-control grid justify-items-center gap-2 border border-dashed p-6 text-center">
                <span className="text-ink-soft text-sm font-normal">
                  {t.admin.table.noMatches}
                </span>
              </li>
            ) : (
              visibleVideos.map(video => (
                <AdminVideoRow
                  key={video.id}
                  video={video}
                  gripLabel={format(t.admin.videoRow.reorder, {
                    title: video.title,
                  })}
                  acceptReorderMime={VIDEO_ORDER_MIME}
                  onDragStartData={dataTransfer =>
                    dataTransfer.setData(VIDEO_ORDER_MIME, video.id)
                  }
                  onReorder={(draggedId, targetId, placement) => {
                    if (!canReorder) return false
                    reorder(draggedId, targetId, placement)
                    return true
                  }}
                  selectable
                  selected={selected.has(video.id)}
                  onToggleSelect={() => toggle(video.id)}
                  meta={
                    <span className="text-ink-soft hidden shrink-0 text-xs font-normal sm:block">
                      {video.sectionTitle
                        ? format(t.admin.table.placement, {
                            topic: video.topicTitle ?? t.admin.table.noTopic,
                            section: video.sectionTitle,
                          })
                        : (video.topicTitle ?? t.admin.table.noTopic)}
                    </span>
                  }
                />
              ))
            )}
          </ul>
        </>
      )}
    </div>
  )
}

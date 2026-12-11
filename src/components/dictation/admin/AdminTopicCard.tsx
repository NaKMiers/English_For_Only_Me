'use client'

import { ChevronDown, Pencil, Trash2, X } from 'lucide-react'
import type { ReactNode } from 'react'
import { useId, useOptimistic, useState, useTransition } from 'react'

import { AdminMenuTrigger } from '@/components/admin/AdminMenuTrigger'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { ActionButton } from '@/components/ui/ActionButton'
import { getTopicTileImageUrl } from '@/components/dictation/browse/topicThumbnailUrl'
import { PageTag } from '@/components/ui/PageTag'
import { format, plural } from '@/i18n/format'
import { useMessages } from '@/i18n/client'
import { cn } from '@/lib/utils'
import {
  createSectionAction,
  deleteSectionAction,
  deleteTopicAction,
  moveVideoAction,
  removeVideoFromSectionAction,
  setTopicPublicAction,
  reorderSectionsAction,
  reorderVideosAction,
  updateSectionAction,
  updateTopicAction,
} from '@/modules/dictation/content/adminActions'

import { ConfirmSubmitButton } from './ConfirmSubmitButton'
import { AdminTopicMediaKind } from './AdminTopicMediaKind'
import { AdminTopicThumbnailFields } from './AdminTopicThumbnailFields'
import { AdminVideoRow } from './AdminVideoRow'
import {
  DropZone,
  MIME_SECTION,
  MIME_TOPIC,
  MIME_VIDEO,
  MIME_VIDEO_SECTION,
  ReorderHandle,
  reorderIds,
  type AdminSectionVideo,
} from './adminVideoDnd'

export type { AdminSectionVideo }

export interface AdminSectionData {
  id: string
  title: string
  videos: AdminSectionVideo[]
}

export interface AdminTopicData {
  id: string
  slug: string
  title: string
  description: string | null
  thumbnailUrl: string | null
  order: number
  hasVideoMedia: boolean
  /** Listed for learners on /dictation. */
  isPublic: boolean
  videoCount: number
  sections: AdminSectionData[]
  ungrouped: AdminSectionVideo[]
}

const input =
  'border-line min-h-11 rounded-control border bg-surface px-3 py-2 font-sans text-base font-semibold'
const menuButton =
  'flex min-h-11 w-full items-center gap-2 rounded-tag px-3 font-sans text-sm font-semibold whitespace-nowrap transition-colors'
const menuDangerButton = `${menuButton} text-danger hover:bg-danger hover:text-surface focus:bg-danger focus:text-surface`

function AdminCardActionsMenu({
  label,
  children,
}: {
  label: string
  children: ReactNode
}) {
  const t = useMessages()

  return (
    <DropdownMenu>
      <AdminMenuTrigger
        label={label}
        title={t.admin.menu.trigger}
      />
      <DropdownMenuContent
        align="end"
        className="w-44"
      >
        {children}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/**
 * Merge fresh server sections with the local (optimistically reordered) copy.
 * Keeps the local video order for any section whose set of video ids matches the
 * server's (a pure reorder we already applied), and takes the server version for
 * sections whose membership changed. Uses the server's video objects either way
 * so other fields stay fresh.
 */
export function reconcileSections(
  local: AdminSectionData[],
  server: AdminSectionData[]
): AdminSectionData[] {
  const localById = new Map(local.map(section => [section.id, section]))

  return server.map(serverSection => {
    const localSection = localById.get(serverSection.id)
    if (!localSection) return serverSection

    const localOrder = localSection.videos.map(video => video.id)
    const serverIds = new Set(serverSection.videos.map(video => video.id))
    const sameSet =
      localOrder.length === serverSection.videos.length &&
      localOrder.every(id => serverIds.has(id))
    if (!sameSet) return serverSection

    const byId = new Map(serverSection.videos.map(video => [video.id, video]))
    return {
      ...serverSection,
      videos: localOrder.flatMap(id => {
        const video = byId.get(id)
        return video ? [video] : []
      }),
    }
  })
}

/** Put sections in the given id order; ids not present are skipped. */
export function orderSectionsByIds(
  sections: AdminSectionData[],
  ids: string[]
): AdminSectionData[] {
  const byId = new Map(sections.map(section => [section.id, section]))
  const ordered = ids.flatMap(id => {
    const section = byId.get(id)
    return section ? [section] : []
  })
  const listed = new Set(ids)

  return [...ordered, ...sections.filter(section => !listed.has(section.id))]
}

function SectionBlock({
  section,
  onDropVideo,
  onReorder,
  onReorderVideo,
  onReorderVideoToEnd,
}: {
  section: AdminSectionData
  onDropVideo: (videoId: string, sectionId: string) => void
  onReorder: (draggedId: string, beforeId: string) => void
  onReorderVideo: (
    section: AdminSectionData,
    draggedId: string,
    targetId: string,
    placement: 'before' | 'after'
  ) => boolean
  onReorderVideoToEnd: (
    section: AdminSectionData,
    draggedId: string,
    sourceSectionId: string
  ) => boolean
}) {
  const t = useMessages()
  const [open, setOpen] = useState(false)
  const [editingTitle, setEditingTitle] = useState(false)

  return (
    <DropZone
      accept={MIME_SECTION}
      onDrop={draggedId => onReorder(draggedId, section.id)}
      className="min-w-0"
    >
      <DropZone
        accept={MIME_VIDEO}
        onDrop={videoId => onDropVideo(videoId, section.id)}
        onEnter={() => setOpen(true)}
        className="border-line bg-tint rounded-control min-w-0 border"
      >
        <div className="flex items-center justify-between gap-2 px-3 py-2">
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <ReorderHandle
              mime={MIME_SECTION}
              id={section.id}
              label={format(t.admin.section.reorder, { title: section.title })}
            />
            {editingTitle ? (
              <form
                action={async formData => {
                  const result = await updateSectionAction(formData)
                  if (!result?.ok) return

                  setEditingTitle(false)
                }}
                className="flex min-w-0 flex-1 items-center gap-2"
              >
                <input
                  type="hidden"
                  name="id"
                  value={section.id}
                />
                <Input
                  name="title"
                  defaultValue={section.title}
                  required
                  autoFocus
                  className={`${input} min-h-9 flex-1 py-1 text-sm`}
                />
                <ActionButton
                  type="submit"
                  tone="primary"
                  className="min-h-9 border px-3 text-xs shadow-none"
                >
                  {t.common.actions.save}
                </ActionButton>
                <ActionButton
                  type="button"
                  tone="paper"
                  onClick={() => setEditingTitle(false)}
                  className="min-h-9 border px-3 text-xs shadow-none"
                >
                  {t.common.actions.cancel}
                </ActionButton>
              </form>
            ) : (
              <button
                type="button"
                aria-expanded={open}
                onClick={() => setOpen(v => !v)}
                className="soft-press hover-pop rounded-control flex min-w-0 flex-1 items-center gap-2 text-left"
              >
                <ChevronDown
                  aria-hidden="true"
                  className={cn(
                    'size-4 transition-transform',
                    open && 'rotate-180'
                  )}
                />
                <span className="truncate font-sans text-sm font-semibold">
                  {section.title}
                </span>
                <PageTag tone="pale">{section.videos.length}</PageTag>
              </button>
            )}
          </div>
          {!editingTitle && (
            <AdminCardActionsMenu
              label={format(t.admin.menu.triggerFor, { title: section.title })}
            >
              <DropdownMenuItem
                onClick={() => {
                  setEditingTitle(true)
                  setOpen(true)
                }}
              >
                <Pencil aria-hidden="true" />
                {t.common.actions.edit}
              </DropdownMenuItem>
              {/* Remove only shows when it can run (an empty section): no
                  disabled item with a tooltip-only reason. */}
              {section.videos.length === 0 ? (
                <>
                  <DropdownMenuSeparator />
                  <form action={deleteSectionAction}>
                    <input
                      type="hidden"
                      name="id"
                      value={section.id}
                    />
                    <ConfirmSubmitButton
                      confirmTitle={t.admin.section.removeTitle}
                      confirmMessage={format(t.admin.section.removeMessage, {
                        title: section.title,
                      })}
                      confirmLabel={t.admin.section.removeConfirm}
                      className={menuDangerButton}
                    >
                      <X
                        aria-hidden="true"
                        className="size-4"
                      />
                      {t.admin.section.remove}
                    </ConfirmSubmitButton>
                  </form>
                </>
              ) : null}
            </AdminCardActionsMenu>
          )}
        </div>
        {open && (
          <ul
            onDragOver={event => {
              if (!event.dataTransfer.types.includes(MIME_VIDEO)) return
              event.preventDefault()
              event.dataTransfer.dropEffect = 'move'
            }}
            onDrop={event => {
              if (!event.dataTransfer.types.includes(MIME_VIDEO)) return

              const draggedId = event.dataTransfer.getData(MIME_VIDEO)
              const sourceSectionId =
                event.dataTransfer.getData(MIME_VIDEO_SECTION)
              const handled =
                draggedId && sourceSectionId
                  ? onReorderVideoToEnd(section, draggedId, sourceSectionId)
                  : false

              if (!handled) return
              event.preventDefault()
              event.stopPropagation()
            }}
            className="border-line grid gap-2 border-t p-2"
          >
            {section.videos.length === 0 ? (
              <li className="text-ink-soft p-2 text-sm">
                {t.admin.section.empty}
              </li>
            ) : (
              section.videos.map(video => (
                <AdminVideoRow
                  key={video.id}
                  video={video}
                  gripLabel={format(t.admin.videoRow.reorder, {
                    title: video.title,
                  })}
                  acceptReorderMime={MIME_VIDEO}
                  onDragStartData={dataTransfer => {
                    dataTransfer.setData(MIME_VIDEO, video.id)
                    dataTransfer.setData(MIME_VIDEO_SECTION, section.id)
                  }}
                  onReorder={(draggedId, targetId, placement) =>
                    onReorderVideo(section, draggedId, targetId, placement)
                  }
                  menuActions={
                    <form
                      action={removeVideoFromSectionAction}
                      className="shrink-0"
                    >
                      <input
                        type="hidden"
                        name="videoId"
                        value={video.id}
                      />
                      <DropdownMenuItem
                        render={<button type="submit" />}
                        nativeButton
                        variant="destructive"
                        className="w-full"
                      >
                        <X aria-hidden="true" />
                        {t.admin.section.remove}
                      </DropdownMenuItem>
                    </form>
                  }
                />
              ))
            )}
          </ul>
        )}
      </DropZone>
    </DropZone>
  )
}

/**
 * Shows or hides the topic on the learner's /dictation page. Flips at once;
 * the action revalidates the page, so its response carries the saved value.
 */
function TopicPublicSwitch({ topic }: { topic: AdminTopicData }) {
  const t = useMessages()
  const switchId = useId()
  const [isPublic, setIsPublic] = useOptimistic(topic.isPublic)
  const [, startTransition] = useTransition()

  function change(next: boolean) {
    startTransition(async () => {
      setIsPublic(next)
      await setTopicPublicAction({ topicId: topic.id, isPublic: next })
    })
  }

  return (
    <Label
      className="text-ink-soft flex min-h-9 cursor-pointer items-center gap-2 font-sans text-xs font-semibold"
      htmlFor={switchId}
    >
      <Switch
        aria-label={format(t.admin.topicCard.publicFor, { title: topic.title })}
        checked={isPublic}
        id={switchId}
        onCheckedChange={change}
      />
      {t.admin.topicCard.public}
    </Label>
  )
}

export function AdminTopicCard({ topic }: { topic: AdminTopicData }) {
  const t = useMessages()
  const [editing, setEditing] = useState(false)
  const [expanded, setExpanded] = useState(false)
  const [, startTransition] = useTransition()

  // Local copy of the sections so a reorder (of sections, or of videos within
  // one) shows instantly instead of waiting for the server action round-trip.
  // The actions revalidate the page, so the action response itself carries the
  // fresh server data - no client router.refresh() on top. When it arrives we
  // reconcile it during render (the React-recommended alternative to a
  // prop-syncing effect): a section whose video *set* is unchanged keeps the
  // order the user just dragged - otherwise the post-refresh render would snap
  // it back to the server's ordering and undo the drag. A section whose set
  // changed (a move/add/remove) adopts the server version wholesale.
  const [sections, setSections] = useState(topic.sections)
  const [serverSections, setServerSections] = useState(topic.sections)
  if (serverSections !== topic.sections) {
    setServerSections(topic.sections)
    setSections(prev => reconcileSections(prev, topic.sections))
  }

  function moveVideo(videoId: string, sectionId: string | null) {
    startTransition(async () => {
      await moveVideoAction({ videoId, topicId: topic.id, sectionId })
    })
  }

  // Persist a section's new video order, updating the UI optimistically first.
  function applySectionOrder(sectionId: string, orderedIds: string[]) {
    setSections(prev =>
      prev.map(section => {
        if (section.id !== sectionId) return section
        const byId = new Map(section.videos.map(video => [video.id, video]))
        const videos = orderedIds.flatMap(id => {
          const video = byId.get(id)
          return video ? [video] : []
        })
        return { ...section, videos }
      })
    )
    startTransition(async () => {
      await reorderVideosAction(orderedIds)
    })
  }

  function reorderSection(draggedId: string, beforeId: string) {
    if (draggedId === beforeId) return
    const next = reorderIds(
      sections.map(s => s.id),
      draggedId,
      beforeId
    )
    // Optimistic: the server re-render arrives in the same order, and
    // reconcileSections follows the server's section order either way.
    setSections(prev => orderSectionsByIds(prev, next))
    startTransition(async () => {
      await reorderSectionsAction(next)
    })
  }

  function reorderSectionVideo(
    section: AdminSectionData,
    draggedId: string,
    targetId: string,
    placement: 'before' | 'after'
  ) {
    if (draggedId === targetId) return false

    const current = section.videos.map(video => video.id)
    if (!current.includes(draggedId)) return false

    const without = current.filter(id => id !== draggedId)
    const targetIndex = without.indexOf(targetId)
    if (targetIndex === -1) return false

    const insertIndex = placement === 'after' ? targetIndex + 1 : targetIndex
    const next = [...without]
    next.splice(insertIndex, 0, draggedId)

    applySectionOrder(section.id, next)
    return true
  }

  function reorderSectionVideoToEnd(
    section: AdminSectionData,
    draggedId: string,
    sourceSectionId: string
  ) {
    if (sourceSectionId !== section.id) return false

    const current = section.videos.map(video => video.id)
    if (!current.includes(draggedId)) return false
    if (current.at(-1) === draggedId) return true

    const next = [...current.filter(id => id !== draggedId), draggedId]

    applySectionOrder(section.id, next)
    return true
  }

  return (
    <div
      // Auto-expand a collapsed topic when a VIDEO is dragged over it (so its
      // sections become droppable). Ignore topic-reorder drags.
      onDragOver={event => {
        if (!expanded && event.dataTransfer.types.includes(MIME_VIDEO))
          setExpanded(true)
      }}
      className="border-line bg-surface rounded-panel grid min-w-0 gap-3 border p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
          <ReorderHandle
            mime={MIME_TOPIC}
            id={topic.id}
            label={format(t.admin.topicCard.reorder, { title: topic.title })}
          />
          <button
            type="button"
            aria-expanded={expanded}
            aria-label={
              expanded ? t.admin.topicCard.collapse : t.admin.topicCard.expand
            }
            onClick={() => setExpanded(v => !v)}
            className="soft-press hover-pop rounded-control flex min-w-0 flex-1 flex-wrap items-center gap-2 self-stretch text-left"
          >
            <span className="border-line bg-surface rounded-tag grid size-8 shrink-0 place-items-center border">
              <ChevronDown
                aria-hidden="true"
                className={cn(
                  'size-4 transition-transform',
                  expanded && 'rotate-180'
                )}
              />
            </span>
            {/* Small rounded square: the topic's picture, or an empty one. */}
            <span
              aria-hidden="true"
              className="border-line bg-tint rounded-tag size-9 shrink-0 overflow-hidden border bg-cover bg-center"
              data-topic-thumbnail={topic.thumbnailUrl ? 'image' : 'empty'}
              style={
                getTopicTileImageUrl(topic.thumbnailUrl)
                  ? {
                      backgroundImage: `url("${getTopicTileImageUrl(topic.thumbnailUrl)}")`,
                    }
                  : undefined
              }
            />
            <span className="text-brand font-sans text-lg font-semibold">
              {topic.title}
            </span>
            <PageTag tone="pale">
              {plural(
                topic.hasVideoMedia
                  ? t.admin.topicCard.videoCount
                  : t.admin.topicCard.audioCount,
                topic.videoCount
              )}
            </PageTag>
            <span className="text-ink-soft text-xs">/{topic.slug}</span>
          </button>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <TopicPublicSwitch topic={topic} />
          {/* The kind badge sits at the right end of the topic row: yellow
              Video, sky Audio. */}
          {topic.hasVideoMedia ? (
            <PageTag tone="yellow">{t.admin.topicCard.videoTag}</PageTag>
          ) : (
            <PageTag tone="sky">{t.admin.topicCard.audioTag}</PageTag>
          )}
          <AdminCardActionsMenu
            label={format(t.admin.menu.triggerFor, { title: topic.title })}
          >
            <DropdownMenuItem onClick={() => setEditing(v => !v)}>
              {editing ? (
                <X aria-hidden="true" />
              ) : (
                <Pencil aria-hidden="true" />
              )}
              {editing ? t.common.actions.close : t.common.actions.edit}
            </DropdownMenuItem>
            {/* Delete only shows for an empty topic. */}
            {topic.videoCount === 0 ? (
              <>
                <DropdownMenuSeparator />
                <form action={deleteTopicAction}>
                  <input
                    type="hidden"
                    name="id"
                    value={topic.id}
                  />
                  <ConfirmSubmitButton
                    confirmTitle={t.admin.topicCard.deleteTitle}
                    confirmMessage={format(t.admin.topicCard.deleteMessage, {
                      title: topic.title,
                    })}
                    confirmLabel={t.admin.topicCard.deleteConfirm}
                    className={menuDangerButton}
                  >
                    <Trash2
                      aria-hidden="true"
                      className="size-4"
                    />
                    {t.common.actions.delete}
                  </ConfirmSubmitButton>
                </form>
              </>
            ) : null}
          </AdminCardActionsMenu>
        </div>
      </div>

      {editing && (
        <form
          action={async formData => {
            const result = await updateTopicAction(formData)
            if (!result?.ok) return

            setEditing(false)
          }}
          encType="multipart/form-data"
          className="border-line bg-tint rounded-control grid gap-3 border p-3"
        >
          <input
            type="hidden"
            name="id"
            value={topic.id}
          />
          <div className="grid gap-3 md:grid-cols-[auto_1fr]">
            <div className="grid content-start gap-3">
              <AdminTopicThumbnailFields
                defaultUrl={topic.thumbnailUrl}
                title={topic.title}
              />
              <AdminTopicMediaKind defaultVideo={topic.hasVideoMedia} />
            </div>
            <div className="grid gap-3">
              <Label className="grid gap-1 font-sans text-sm font-semibold">
                {t.admin.topicCard.titleLabel}
                <Input
                  name="title"
                  defaultValue={topic.title}
                  required
                  className={input}
                />
              </Label>
              <Label className="grid gap-1 font-sans text-sm font-semibold">
                {t.admin.topicCard.descriptionLabel}
                <Input
                  name="description"
                  defaultValue={topic.description ?? ''}
                  className={input}
                />
              </Label>
            </div>
          </div>
          <p className="text-ink-soft text-xs">
            {format(t.admin.topicCard.renameHint, {
              path: `/dictation/${topic.slug}`,
            })}
          </p>
          <div className="flex flex-wrap items-center justify-end gap-4">
            <ActionButton
              type="submit"
              tone="primary"
            >
              {t.admin.topicCard.saveChanges}
            </ActionButton>
          </div>
        </form>
      )}

      {expanded && (
        <>
          <p className="text-ink-soft text-xs">{t.admin.topicCard.dragHint}</p>

          <div className="grid gap-2">
            {sections.map(section => (
              <SectionBlock
                key={section.id}
                section={section}
                onDropVideo={moveVideo}
                onReorder={reorderSection}
                onReorderVideo={reorderSectionVideo}
                onReorderVideoToEnd={reorderSectionVideoToEnd}
              />
            ))}

            {topic.ungrouped.length > 0 && (
              <DropZone
                accept={MIME_VIDEO}
                onDrop={videoId => moveVideo(videoId, null)}
                className="border-line bg-tint rounded-control border p-2"
              >
                <p className="mb-2 font-sans text-sm font-semibold">
                  {format(t.admin.topicCard.ungrouped, {
                    count: topic.ungrouped.length,
                  })}
                </p>
                <ul className="grid gap-2">
                  {topic.ungrouped.map(video => (
                    <AdminVideoRow
                      key={video.id}
                      video={video}
                      gripLabel={format(t.admin.videoRow.drag, {
                        title: video.title,
                      })}
                      acceptReorderMime={MIME_VIDEO}
                      onDragStartData={dataTransfer =>
                        dataTransfer.setData(MIME_VIDEO, video.id)
                      }
                    />
                  ))}
                </ul>
              </DropZone>
            )}

            <form
              action={createSectionAction}
              className="flex flex-wrap gap-2"
            >
              <input
                type="hidden"
                name="topicId"
                value={topic.id}
              />
              <Input
                name="title"
                placeholder={t.admin.topicCard.newSectionPlaceholder}
                required
                className={`${input} flex-1`}
              />
              <ActionButton
                type="submit"
                tone="primary"
              >
                {t.admin.topicCard.addSection}
              </ActionButton>
            </form>
          </div>
        </>
      )}
    </div>
  )
}

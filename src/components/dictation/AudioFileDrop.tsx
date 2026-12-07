'use client'

import { FileAudio } from 'lucide-react'
import { type DragEvent, type ReactNode, useRef, useState } from 'react'

import { ActionButton } from '@/components/ui/ActionButton'
import { useMessages } from '@/i18n/client'
import { format } from '@/i18n/format'
import { cn } from '@/lib/utils'
import { DICTATION_AUDIO_MAX_BYTES } from '@/modules/dictation/schemas/audioImportPayloadSchema'
import { getAudioFileProblem } from '@/modules/dictation/services/audioImportDecisions'

export const AUDIO_FILE_ACCEPT =
  '.mp3,.m4a,audio/mpeg,audio/mp4,audio/x-m4a,audio/aac'

const MAX_MB = Math.round(DICTATION_AUDIO_MAX_BYTES / (1024 * 1024))

interface Props {
  /** Button text: "Choose audio", "Replace audio". */
  buttonLabel: string
  className?: string
  disabled?: boolean
  /** The chosen file's name, shown in place of the hint. */
  fileName?: string | null
  id: string
  /** A file failed the type / size check (already translated). */
  onInvalid: (message: string) => void
  onPick: (file: File) => void
  /** Extra content after the file line (e.g. a status). */
  trailing?: ReactNode
}

/** The first file of a drag, if the drag carries files at all. */
export function getDroppedFile(dataTransfer: DataTransfer | null) {
  return dataTransfer?.files?.[0] ?? null
}

export function dragHasFiles(dataTransfer: DataTransfer | null) {
  return Boolean(dataTransfer?.types?.includes('Files'))
}

/**
 * Pick an audio file by button or by dropping it on the row. The row lights
 * up while a file is dragged over it, so the drop target is obvious. Every
 * file goes through the same type / size check before `onPick`.
 */
export function AudioFileDrop({
  buttonLabel,
  className,
  disabled = false,
  fileName = null,
  id,
  onInvalid,
  onPick,
  trailing,
}: Props) {
  const text = useMessages().admin.audioImport
  const inputRef = useRef<HTMLInputElement | null>(null)
  // A counter, not a flag: dragenter/dragleave fire for every child.
  const [dragDepth, setDragDepth] = useState(0)
  const isDragging = dragDepth > 0 && !disabled

  function take(file: File | null) {
    if (inputRef.current) inputRef.current.value = ''
    if (!file || disabled) return

    const problem = getAudioFileProblem(file)

    if (problem) {
      onInvalid(
        problem === 'type'
          ? text.fileType
          : format(text.fileTooLarge, { size: MAX_MB })
      )
      return
    }

    onPick(file)
  }

  function handleDragEnter(event: DragEvent<HTMLDivElement>) {
    if (!dragHasFiles(event.dataTransfer)) return
    event.preventDefault()
    setDragDepth(depth => depth + 1)
  }

  function handleDragOver(event: DragEvent<HTMLDivElement>) {
    if (!dragHasFiles(event.dataTransfer)) return
    // Without this the browser opens the file instead of dropping it here.
    event.preventDefault()
    event.dataTransfer.dropEffect = disabled ? 'none' : 'copy'
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    if (!dragHasFiles(event.dataTransfer)) return
    event.preventDefault()
    event.stopPropagation()
    setDragDepth(0)
    take(getDroppedFile(event.dataTransfer))
  }

  return (
    <div
      className={cn(
        'border-line rounded-control flex min-w-0 flex-wrap items-center gap-3 border border-dashed p-2 transition-colors',
        isDragging && 'border-accent-blue bg-pastel-sky',
        className
      )}
      data-dragging={isDragging || undefined}
      onDragEnter={handleDragEnter}
      onDragLeave={() => setDragDepth(depth => Math.max(0, depth - 1))}
      onDragOver={handleDragOver}
      onDrop={handleDrop}
    >
      {/* Raw file input behind a real button (documented exception). */}
      <input
        ref={inputRef}
        id={id}
        type="file"
        accept={AUDIO_FILE_ACCEPT}
        className="sr-only"
        onChange={event => take(event.target.files?.[0] ?? null)}
      />
      <ActionButton
        type="button"
        tone="paper"
        disabled={disabled}
        icon={
          <FileAudio
            aria-hidden="true"
            className="size-5"
          />
        }
        onClick={() => inputRef.current?.click()}
      >
        {buttonLabel}
      </ActionButton>
      <span className="text-ink-soft min-w-0 flex-1 truncate text-sm">
        {isDragging
          ? text.dropHere
          : (fileName ?? format(text.fileHint, { size: MAX_MB }))}
      </span>
      {trailing}
    </div>
  )
}

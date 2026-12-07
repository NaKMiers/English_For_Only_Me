'use client'

import { FileAudio, Save } from 'lucide-react'
import { type FormEvent, useRef, useState } from 'react'

import { InlineNotice } from '@/components/common/InlineNotice'
import { ActionButton } from '@/components/ui/ActionButton'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useMessages } from '@/i18n/client'
import { format } from '@/i18n/format'
import { DICTATION_AUDIO_MAX_BYTES } from '@/modules/dictation/schemas/audioImportPayloadSchema'
import { getAudioFileProblem } from '@/modules/dictation/services/audioImportDecisions'
import type { DictationVideoApiRecord } from '@/modules/dictation/types'
import {
  createDictationAudioLessonApi,
  type UploadedDictationAudio,
  uploadDictationAudioApi,
} from '@/requests/dictationImportsApi'

type Stage = 'idle' | 'uploading' | 'saving'

interface Props {
  /** True while a file uploads or the lesson saves (the caller locks its switch). */
  onBusyChange?: (busy: boolean) => void
  onSaved: (video: DictationVideoApiRecord) => void
}

const ACCEPT = '.mp3,.m4a,audio/mpeg,audio/mp4,audio/x-m4a,audio/aac'

/** Title-case guess from a file name: "the-lost-key_01.mp3" -> "the lost key 01". */
export function titleFromFileName(name: string) {
  return name
    .replace(/\.[^.]+$/, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * Audio lesson import: pick an mp3/m4a, name it, save. The file goes from the
 * browser straight to Cloudinary (signed by our server), then the lesson row
 * is created; the caption step that follows is the same as for YouTube.
 */
export function DictationAudioImportForm({ onBusyChange, onSaved }: Props) {
  const t = useMessages()
  const text = t.admin.audioImport
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const [file, setFile] = useState<File | null>(null)
  const [title, setTitle] = useState('')
  const [stage, setStage] = useState<Stage>('idle')
  // The last file Cloudinary accepted: a failed save retries with it instead
  // of uploading (and orphaning) another copy.
  const [uploaded, setUploaded] = useState<{
    file: File
    result: UploadedDictationAudio
  } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const isBusy = stage !== 'idle'
  const maxMb = Math.round(DICTATION_AUDIO_MAX_BYTES / (1024 * 1024))

  function changeStage(next: Stage) {
    setStage(next)
    onBusyChange?.(next !== 'idle')
  }

  function pickFile(next: File | null) {
    setError(null)

    if (!next) {
      setFile(null)
      return
    }

    const problem = getAudioFileProblem(next)

    if (problem) {
      setFile(null)
      setError(
        problem === 'type'
          ? text.fileType
          : format(text.fileTooLarge, { size: maxMb })
      )
      if (fileInputRef.current) fileInputRef.current.value = ''
      return
    }

    setFile(next)
    // Pre-fill only an empty title: never overwrite what the admin typed.
    setTitle(current => current || titleFromFileName(next.name))
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError(null)

    if (!file) {
      setError(text.fileMissing)
      return
    }

    if (!title.trim()) {
      setError(t.admin.api.audioTitleRequired)
      return
    }

    try {
      let result = uploaded?.file === file ? uploaded.result : null

      if (!result) {
        changeStage('uploading')
        result = await uploadDictationAudioApi(file)
        setUploaded({ file, result })
      }

      changeStage('saving')
      const response = await createDictationAudioLessonApi({
        ...result,
        title: title.trim(),
      })

      onBusyChange?.(false)
      onSaved(response.video)
    } catch (caught) {
      changeStage('idle')
      setError(
        caught instanceof Error && caught.message
          ? caught.message
          : t.admin.api.audioUploadFailed
      )
    }
  }

  return (
    <form
      className="grid gap-4"
      onSubmit={handleSubmit}
    >
      <div className="grid gap-3 sm:grid-cols-[auto_minmax(0,1fr)] sm:items-center">
        {/* Raw file input behind a real button (documented exception). */}
        <input
          ref={fileInputRef}
          id="audio-import-file"
          type="file"
          accept={ACCEPT}
          className="sr-only"
          onChange={event => pickFile(event.target.files?.[0] ?? null)}
        />
        <ActionButton
          type="button"
          tone="paper"
          disabled={isBusy}
          icon={
            <FileAudio
              aria-hidden="true"
              className="size-5"
            />
          }
          onClick={() => fileInputRef.current?.click()}
        >
          {text.chooseFile}
        </ActionButton>
        <span className="text-ink-soft min-w-0 truncate text-sm">
          {file ? file.name : format(text.fileHint, { size: maxMb })}
        </span>
      </div>

      <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
        <div className="grid gap-2">
          <Label
            htmlFor="audio-import-title"
            className="font-sans text-xs font-semibold tracking-normal"
          >
            {text.titleLabel}
          </Label>
          <Input
            id="audio-import-title"
            value={title}
            maxLength={240}
            onChange={event => setTitle(event.target.value)}
            className="border-line bg-surface rounded-control min-h-12 border font-semibold"
          />
        </div>

        <ActionButton
          type="submit"
          disabled={isBusy}
          icon={
            <Save
              aria-hidden="true"
              className="size-5"
            />
          }
        >
          {stage === 'uploading'
            ? text.uploading
            : stage === 'saving'
              ? t.admin.importForm.savingVideo
              : text.save}
        </ActionButton>
      </div>

      {error ? (
        <InlineNotice
          tone="error"
          className="sm:justify-self-end"
        >
          {error}
        </InlineNotice>
      ) : null}
    </form>
  )
}

'use client'

import { Save } from 'lucide-react'
import { type FormEvent, useState } from 'react'

import { InlineNotice } from '@/components/common/InlineNotice'
import { AudioFileDrop } from '@/components/dictation/AudioFileDrop'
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
  /**
   * A file dropped on the import panel while it showed YouTube: the form
   * opens with it already picked (the caller remounts the form per drop).
   */
  initialFile?: File | null
  /** True while a file uploads or the lesson saves (the caller locks its switch). */
  onBusyChange?: (busy: boolean) => void
  onSaved: (video: DictationVideoApiRecord) => void
}

/** The title the admin gave the file: its name without the extension. */
export function titleFromFileName(name: string) {
  return name.replace(/\.[^.]+$/, '').trim()
}

/**
 * Audio lesson import: pick an mp3/m4a, name it, save. The file goes from the
 * browser straight to Cloudinary (signed by our server), then the lesson row
 * is created; the caption step that follows is the same as for YouTube.
 */
export function DictationAudioImportForm({
  initialFile = null,
  onBusyChange,
  onSaved,
}: Props) {
  const t = useMessages()
  const text = t.admin.audioImport
  // A dropped file passes the same type / size check as a picked one.
  const [initialProblem] = useState(() =>
    initialFile ? getAudioFileProblem(initialFile) : null
  )
  const usableInitialFile = initialProblem ? null : initialFile
  const [file, setFile] = useState<File | null>(usableInitialFile)
  const [title, setTitle] = useState(() =>
    usableInitialFile ? titleFromFileName(usableInitialFile.name) : ''
  )
  // Once the admin types a title it is theirs; until then it follows the file.
  const [isTitleEdited, setIsTitleEdited] = useState(false)
  const [stage, setStage] = useState<Stage>('idle')
  // The last file Cloudinary accepted: a failed save retries with it instead
  // of uploading (and orphaning) another copy.
  const [uploaded, setUploaded] = useState<{
    file: File
    result: UploadedDictationAudio
  } | null>(null)
  const [error, setError] = useState<string | null>(() =>
    initialProblem === 'type'
      ? text.fileType
      : initialProblem === 'size'
        ? format(text.fileTooLarge, {
            size: Math.round(DICTATION_AUDIO_MAX_BYTES / (1024 * 1024)),
          })
        : null
  )
  const isBusy = stage !== 'idle'

  function changeStage(next: Stage) {
    setStage(next)
    onBusyChange?.(next !== 'idle')
  }

  function pickFile(next: File) {
    setError(null)
    setFile(next)
    if (!isTitleEdited) setTitle(titleFromFileName(next.name))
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
      <AudioFileDrop
        buttonLabel={text.chooseFile}
        disabled={isBusy}
        fileName={file?.name ?? null}
        id="audio-import-file"
        onInvalid={message => {
          setFile(null)
          setError(message)
        }}
        onPick={pickFile}
      />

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
            onChange={event => {
              setTitle(event.target.value)
              // Clearing the field hands it back to the file name.
              setIsTitleEdited(event.target.value.trim() !== '')
            }}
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

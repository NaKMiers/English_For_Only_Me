'use client'

import { useState } from 'react'

import { ConfirmDialog } from '@/components/common/ConfirmDialog'
import { InlineNotice } from '@/components/common/InlineNotice'
import { AudioFileDrop } from '@/components/dictation/AudioFileDrop'
import { ActionButton } from '@/components/ui/ActionButton'
import { useMessages } from '@/i18n/client'
import { format } from '@/i18n/format'
import type { DictationVideoApiRecord } from '@/modules/dictation/types'
import {
  replaceDictationAudioApi,
  type UploadedDictationAudio,
  uploadDictationAudioApi,
} from '@/requests/dictationImportsApi'

type Stage = 'idle' | 'uploading' | 'saving'

interface Props {
  onReplaced: (video: DictationVideoApiRecord) => void
  videoId: string
}

/**
 * Swap a saved audio lesson's file: pick or drop a new one, confirm (the old
 * file is deleted for good), upload, then point the lesson at it. Captions
 * stay; the success line reminds the admin to re-upload them if the new
 * recording is timed differently.
 */
export function DictationAudioReplace({ onReplaced, videoId }: Props) {
  const t = useMessages()
  const text = t.admin.audioImport
  // The picked file stays after a failure, so Try again can reuse it.
  const [pending, setPending] = useState<File | null>(null)
  const [isConfirmOpen, setIsConfirmOpen] = useState(false)
  const [stage, setStage] = useState<Stage>('idle')
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  // The last upload Cloudinary accepted: a failed save retries with it
  // instead of uploading (and orphaning) another copy.
  const [uploaded, setUploaded] = useState<{
    file: File
    result: UploadedDictationAudio
  } | null>(null)
  const isBusy = stage !== 'idle'

  async function replace(file: File) {
    setError(null)
    setNotice(null)

    try {
      let result = uploaded?.file === file ? uploaded.result : null

      if (!result) {
        setStage('uploading')
        result = await uploadDictationAudioApi(file)
        setUploaded({ file, result })
      }

      setStage('saving')
      const response = await replaceDictationAudioApi(videoId, result)

      setStage('idle')
      setPending(null)
      setUploaded(null)
      setNotice(text.replaced)
      onReplaced(response.video)
    } catch (caught) {
      setStage('idle')
      setError(
        caught instanceof Error && caught.message
          ? caught.message
          : t.admin.api.audioReplaceFailed
      )
    }
  }

  return (
    <div className="grid gap-2">
      <AudioFileDrop
        buttonLabel={text.replaceFile}
        disabled={isBusy}
        fileName={
          stage === 'uploading'
            ? text.uploading
            : stage === 'saving'
              ? text.replacing
              : (pending?.name ?? null)
        }
        id="audio-replace-file"
        onInvalid={message => {
          setPending(null)
          setNotice(null)
          setError(message)
        }}
        onPick={file => {
          setError(null)
          setNotice(null)
          setPending(file)
          setIsConfirmOpen(true)
        }}
      />

      {error ? (
        <InlineNotice
          tone="error"
          action={
            pending ? (
              <ActionButton
                type="button"
                tone="paper"
                disabled={isBusy}
                onClick={() => void replace(pending)}
              >
                {text.retry}
              </ActionButton>
            ) : null
          }
        >
          {error}
        </InlineNotice>
      ) : null}
      {notice ? <InlineNotice>{notice}</InlineNotice> : null}

      <ConfirmDialog
        cancelLabel={t.common.actions.cancel}
        confirmLabel={text.replaceConfirm}
        description={format(text.replaceDescription, {
          name: pending?.name ?? '',
        })}
        onConfirm={() => {
          if (pending) void replace(pending)
        }}
        onOpenChange={setIsConfirmOpen}
        open={isConfirmOpen}
        title={text.replaceTitle}
      />
    </div>
  )
}

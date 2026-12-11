'use client'

import { ChevronDown, Plus } from 'lucide-react'
import { useActionState, useState } from 'react'

import {
  Collapsible,
  CollapsiblePanel,
  CollapsibleTrigger,
} from '@/components/ui/collapsible'
import { Input } from '@/components/ui/input'
import { ActionButton } from '@/components/ui/ActionButton'
import { useMessages } from '@/i18n/client'
import { createTopicAction } from '@/modules/dictation/content/adminActions'

import { AdminTopicMediaKind } from './AdminTopicMediaKind'
import { AdminTopicThumbnailFields } from './AdminTopicThumbnailFields'

const input =
  'border-line min-h-11 rounded-control border bg-surface px-3 py-2 font-sans text-base font-semibold'

/** Closed until the admin needs it; closes again after a topic is created. */
export function AdminCreateTopicForm() {
  const t = useMessages()
  const [open, setOpen] = useState(false)
  // formResetKey remounts the thumbnail field after a successful create so
  // its preview (React state, not a native input) clears along with the form.
  const [formResetKey, action] = useActionState(
    async (key: number, formData: FormData) => {
      await createTopicAction(formData)
      setOpen(false)
      return key + 1
    },
    0
  )

  return (
    <Collapsible
      open={open}
      onOpenChange={setOpen}
      className="border-line bg-surface rounded-panel grid border"
    >
      <CollapsibleTrigger className="group/create soft-press hover:bg-tint-soft rounded-panel flex min-h-14 items-center gap-2 px-4 text-left">
        <Plus
          aria-hidden="true"
          className="size-5"
        />
        <span className="flex-1 font-sans text-base font-semibold">
          {t.admin.createTopic.heading}
        </span>
        <ChevronDown
          aria-hidden="true"
          className="size-5 transition-transform group-data-panel-open/create:rotate-180"
        />
      </CollapsibleTrigger>
      <CollapsiblePanel>
        <form
          action={action}
          encType="multipart/form-data"
          className="grid gap-3 px-4 pb-4"
        >
          <div className="grid gap-3 md:grid-cols-[auto_1fr]">
            <div className="grid content-start gap-3">
              <AdminTopicThumbnailFields
                key={formResetKey}
                title={t.admin.createTopic.thumbnailTarget}
              />
              <AdminTopicMediaKind key={formResetKey} />
            </div>
            <div className="grid gap-3">
              <Input
                name="title"
                placeholder={t.admin.createTopic.titlePlaceholder}
                required
                className={input}
              />
              <Input
                name="description"
                placeholder={t.admin.createTopic.descriptionPlaceholder}
                className={input}
              />
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-end gap-4">
            <ActionButton
              type="submit"
              tone="primary"
            >
              {t.admin.createTopic.submit}
            </ActionButton>
          </div>
        </form>
      </CollapsiblePanel>
    </Collapsible>
  )
}

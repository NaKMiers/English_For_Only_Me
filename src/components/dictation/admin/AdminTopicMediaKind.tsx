'use client'

import { Headphones, Video } from 'lucide-react'
import { useState } from 'react'

import { Segmented } from '@/components/ui/segmented'
import { useMessages } from '@/i18n/client'

interface Props {
  /** Starts on Video (the badge on) or Audio (off). */
  defaultVideo?: boolean
}

/**
 * The topic's kind as a Video / Audio switch. The form still reads the old
 * `hasVideoMedia` field: "on" for Video, absent for Audio.
 */
export function AdminTopicMediaKind({ defaultVideo = true }: Props) {
  const text = useMessages().admin.mediaKind
  const [kind, setKind] = useState<'audio' | 'video'>(
    defaultVideo ? 'video' : 'audio'
  )

  return (
    <>
      {kind === 'video' ? (
        <input
          type="hidden"
          name="hasVideoMedia"
          value="on"
        />
      ) : null}
      <Segmented
        className="w-full flex-nowrap"
        label={text.label}
        onChange={setKind}
        options={[
          { icon: <Video />, label: text.video, value: 'video' },
          { icon: <Headphones />, label: text.audio, value: 'audio' },
        ]}
        size="sm"
        value={kind}
      />
    </>
  )
}

'use client'

import { Headphones } from 'lucide-react'
import Image from 'next/image'

import { useMessages } from '@/i18n/client'
import { format } from '@/i18n/format'
import { cn } from '@/lib/utils'
import type { DictationMediaKind } from '@/modules/dictation/types'

interface Props {
  className?: string
  /** Hint for above-the-fold cards without forcing a head preload. */
  fetchPriority?: 'auto' | 'high' | 'low'
  /** Audio lessons draw the sky headphones tile instead of a picture. */
  mediaKind?: DictationMediaKind
  /** Above-the-fold: load eagerly at high priority instead of lazily. */
  priority?: boolean
  sizes?: string
  thumbnailUrl?: string | null
  title: string
  youtubeVideoId?: string | null
}

const YOUTUBE_ID_PATTERN = /^[A-Za-z0-9_-]{11}$/
const YOUTUBE_THUMBNAIL_HOSTS = new Set(['i.ytimg.com', 'img.youtube.com'])
// hqdefault is 480x360 with letterbox bars baked in; mqdefault is a true 16:9
// 320x180 - a third of the bytes and the exact shape of the card.
const YOUTUBE_HQ_PATH =
  /^\/(vi|vi_webp)\/([A-Za-z0-9_-]{11})\/hqdefault\.(jpg|webp)$/

export function getSafeThumbnailUrl({
  thumbnailUrl,
  youtubeVideoId,
}: Pick<Props, 'thumbnailUrl' | 'youtubeVideoId'>) {
  if (thumbnailUrl)
    try {
      const url = new URL(thumbnailUrl)

      if (
        url.protocol === 'https:' &&
        YOUTUBE_THUMBNAIL_HOSTS.has(url.hostname)
      ) {
        url.pathname = url.pathname.replace(
          YOUTUBE_HQ_PATH,
          '/$1/$2/mqdefault.$3'
        )
        return url.toString()
      }
    } catch {
      return null
    }

  if (youtubeVideoId && YOUTUBE_ID_PATTERN.test(youtubeVideoId))
    return `https://i.ytimg.com/vi/${youtubeVideoId}/mqdefault.jpg`

  return null
}

export function DictationVideoThumbnail({
  className,
  fetchPriority,
  mediaKind = 'youtube',
  priority = false,
  sizes = '(min-width: 1024px) 33vw, 100vw',
  thumbnailUrl,
  title,
  youtubeVideoId,
}: Props) {
  const text = useMessages().dictation.thumbnail
  const isAudio = mediaKind === 'audio'
  const safeThumbnailUrl = isAudio
    ? null
    : getSafeThumbnailUrl({
        thumbnailUrl,
        youtubeVideoId,
      })

  return (
    <div
      className={cn(
        'border-line bg-tint rounded-control relative aspect-video w-full overflow-hidden border',
        isAudio && 'bg-pastel-sky',
        className
      )}
      data-media-kind={mediaKind}
    >
      {isAudio ? (
        // The tile itself says "audio": no picture to wait for, no label.
        <div className="grid h-full place-items-center">
          <Headphones
            aria-label={format(text.audioAlt, { title })}
            role="img"
            className="text-accent-blue size-1/4 max-h-12 min-h-5 max-w-12 min-w-5"
          />
        </div>
      ) : safeThumbnailUrl ? (
        <Image
          src={safeThumbnailUrl}
          alt={format(text.alt, { title })}
          fill
          loading={priority ? 'eager' : 'lazy'}
          fetchPriority={priority ? 'high' : fetchPriority}
          sizes={sizes}
          unoptimized
          className="object-cover"
        />
      ) : (
        <div className="grid h-full place-items-center p-4 text-center">
          <span className="font-sans text-sm leading-5 font-semibold tracking-normal">
            {text.none}
          </span>
        </div>
      )}
    </div>
  )
}

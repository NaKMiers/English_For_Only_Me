'use client'

import { SlidersHorizontal } from 'lucide-react'
import { useState } from 'react'

import { IconButton } from '@/components/ui/IconButton'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { useMessages } from '@/i18n/client'
import type {
  BrowseFilter,
  BrowseMedia,
} from '@/modules/dictation/content/browseFilter'
import { DICTATION_LEVELS, isDictationLevel } from '@/modules/dictation/levels'

const controlClass =
  'border-line min-h-11 rounded-control border bg-surface px-3 py-2 font-sans text-sm'

/**
 * The topic page's search and filters. It only reports changes: the list is
 * filtered in the browser (TopicLessonBrowser), so typing never waits on the
 * server. The level and Video / Audio filters fold behind a small filter
 * button next to the field and stay open while either is set. The list
 * always keeps the course order, so there is no sort control.
 */
export function BrowseToolbar({
  filter,
  onChange,
}: {
  filter: BrowseFilter
  onChange: (changes: Partial<BrowseFilter>) => void
}) {
  const text = useMessages().dictation.browse
  const [showFilters, setShowFilters] = useState(
    Boolean(filter.level || filter.media)
  )

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Input
        type="search"
        aria-label={text.searchLabel}
        placeholder={text.search}
        value={filter.search}
        onChange={event => onChange({ search: event.target.value })}
        className={`${controlClass} min-w-40 flex-1`}
      />
      {showFilters || filter.level || filter.media ? (
        <>
          <Select
            value={filter.level ?? ''}
            onValueChange={value =>
              onChange({ level: isDictationLevel(value) ? value : null })
            }
          >
            <SelectTrigger aria-label={text.level}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="">{text.allLevels}</SelectItem>
              {DICTATION_LEVELS.map(l => (
                <SelectItem
                  key={l}
                  value={l}
                >
                  {l}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select
            value={filter.media ?? ''}
            onValueChange={value =>
              onChange({
                media:
                  value === 'video' || value === 'audio'
                    ? (value as BrowseMedia)
                    : null,
              })
            }
          >
            <SelectTrigger aria-label={text.media}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="">{text.allMedia}</SelectItem>
              <SelectItem value="video">{text.mediaVideo}</SelectItem>
              <SelectItem value="audio">{text.mediaAudio}</SelectItem>
            </SelectContent>
          </Select>
        </>
      ) : (
        <IconButton
          label={text.filters}
          onClick={() => setShowFilters(true)}
        >
          <SlidersHorizontal
            aria-hidden="true"
            className="size-4"
          />
        </IconButton>
      )}
    </div>
  )
}

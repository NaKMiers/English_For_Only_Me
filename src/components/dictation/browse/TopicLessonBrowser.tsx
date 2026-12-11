'use client'

import { SearchX } from 'lucide-react'
import { useDeferredValue, useMemo, useState } from 'react'

import { EmptyState } from '@/components/journey/EmptyState'
import { ActionButton } from '@/components/ui/ActionButton'
import { plural } from '@/i18n/format'
import type { Messages } from '@/i18n/messages'
import {
  filterLessons,
  isBrowseFilterActive,
  type BrowseFilter,
} from '@/modules/dictation/content/browseFilter'

import { BrowseToolbar } from './BrowseToolbar'
import { BrowseVideoList } from './BrowseVideoList'
import {
  SectionAccordion,
  sectionPanelId,
  type BrowseSectionGroup,
} from './SectionAccordion'
import { TopicContinueFloat } from './TopicContinueFloat'

const NO_FILTER: BrowseFilter = { search: '', level: null, media: null }

/**
 * The topic page's lessons with search, filters and order that all run in the
 * browser. The page sends every lesson of the topic once; each keystroke or
 * pick filters that list here, as plain state: no request, and the address
 * bar is never touched (writing it per keystroke made typing lag). No filter:
 * the sections fold as usual and the floating Continue leads to the next
 * lesson. Any filter: one flat list of the matches, in course order.
 */
export function TopicLessonBrowser({
  continueLabel,
  folded,
  groups,
  labels,
  next,
}: {
  continueLabel: string
  /** More than one section: they fold, and Continue opens the right one. */
  folded: boolean
  groups: BrowseSectionGroup[]
  labels: Messages['dictation']['browse']
  next: { groupKey: string; videoId: string } | null
}) {
  const [filter, setFilter] = useState(NO_FILTER)
  // Typing stays instant: the long result list re-renders a beat later.
  const deferredFilter = useDeferredValue(filter)
  const filtering = isBrowseFilterActive(deferredFilter)
  const matches = useMemo(
    () => (filtering ? filterLessons(groups, deferredFilter) : []),
    [deferredFilter, filtering, groups]
  )
  const nextId = next?.videoId ?? null

  function update(changes: Partial<BrowseFilter>) {
    setFilter(current => ({ ...current, ...changes }))
  }

  return (
    <>
      <BrowseToolbar
        filter={filter}
        onChange={update}
      />

      {filtering ? (
        <div className="grid gap-4">
          <p
            aria-live="polite"
            className="text-ink-soft text-sm font-medium"
          >
            {plural(labels.lessons, matches.length)}
          </p>
          {matches.length === 0 ? (
            <EmptyState
              body={
                <ActionButton
                  onClick={() => update(NO_FILTER)}
                  tone="paper"
                  type="button"
                >
                  {labels.clearFilters}
                </ActionButton>
              }
              icon={<SearchX />}
              title={labels.noMatches}
            />
          ) : (
            <BrowseVideoList
              videos={matches}
              labels={labels.card}
              nextId={nextId}
              priorityCount={0}
            />
          )}
        </div>
      ) : (
        <SectionAccordion
          groups={groups}
          labels={labels}
          nextId={nextId}
          openKey={next?.groupKey ?? null}
        />
      )}

      {/* No Continue over results: its card may not be in the list. */}
      {next && !filtering ? (
        <TopicContinueFloat
          label={continueLabel}
          panelId={folded ? sectionPanelId(next.groupKey) : null}
          videoId={next.videoId}
        />
      ) : null}
    </>
  )
}

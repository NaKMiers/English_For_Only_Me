import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, test, vi } from 'vitest'

import { en } from '@/i18n/messages/en'

import type { BrowseVideoItem } from './BrowseVideoList'
import type { BrowseSectionGroup } from './SectionAccordion'
import { TopicLessonBrowser } from './TopicLessonBrowser'

vi.mock('next/navigation', () => ({
  usePathname: () => '/dictation/ielts-listening',
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}))
// The real float waits for layout to place itself, which jsdom has not.
vi.mock('./TopicContinueFloat', () => ({
  TopicContinueFloat: ({ videoId }: { videoId: string }) => (
    <p>Continue to {videoId}</p>
  ),
}))
vi.mock('@/modules/dictation/content/favoriteActions', () => ({
  setFavoriteAction: vi.fn(),
}))

function lesson(
  id: string,
  title: string,
  extra: Partial<BrowseVideoItem> = {}
): BrowseVideoItem {
  return {
    completions: 0,
    favorited: false,
    id,
    inProgress: false,
    level: 'B2',
    mediaKind: 'audio',
    practiceHref: `/dictation/videos/${id}/practice`,
    thumbnailUrl: null,
    title,
    youtubeVideoId: null,
    ...extra,
  }
}

const groups: BrowseSectionGroup[] = [
  {
    key: 'cam-21',
    title: 'Cam 21 (2026)',
    videos: [
      lesson('a', 'Beginner Sailing Course Inquiry', {
        label: 'Cam 21 - Test 1 - Part 1',
        level: 'B1',
      }),
      lesson('b', 'Becoming a Film Makeup Artist', {
        label: 'Cam 21 - Test 1 - Part 2',
      }),
    ],
  },
  {
    key: 'cam-20',
    title: 'Cam 20 (2025)',
    videos: [
      lesson('c', 'Restaurant Recommendations', {
        label: 'Cam 20 - Test 1 - Part 1',
      }),
    ],
  },
]

function renderBrowser() {
  return render(
    <TopicLessonBrowser
      continueLabel="Continue"
      folded
      groups={groups}
      labels={en.dictation.browse}
      next={{ groupKey: 'cam-21', videoId: 'b' }}
    />
  )
}

function search(value: string) {
  fireEvent.change(screen.getByRole('searchbox', { name: 'Search lessons' }), {
    target: { value },
  })
}

function cardLinks() {
  return screen
    .queryAllByRole('link', { name: /^Practice / })
    .map(link => link.getAttribute('aria-label'))
}

describe('TopicLessonBrowser', () => {
  test('no filter: the sections fold and Continue shows', () => {
    renderBrowser()

    expect(screen.getByText('Cam 21 (2026)')).toBeTruthy()
    expect(screen.getByText('Cam 20 (2025)')).toBeTruthy()
    expect(screen.getByText('Continue to b')).toBeTruthy()
  })

  test('typing filters in the browser and leaves the address bar alone', async () => {
    window.history.replaceState(null, '', '/dictation/ielts-listening')
    renderBrowser()

    search('sailing')

    expect(await screen.findByText('1 lesson')).toBeTruthy()
    expect(cardLinks()).toEqual([
      'Practice Cam 21 - Test 1 - Part 1: Beginner Sailing Course Inquiry',
    ])
    expect(screen.queryByText('Cam 20 (2025)')).toBeNull()
    expect(screen.queryByText('Continue to b')).toBeNull()
    expect(window.location.search).toBe('')
  })

  test('results keep the course order', async () => {
    renderBrowser()

    search('part 1')

    expect(await screen.findByText('2 lessons')).toBeTruthy()
    expect(cardLinks()).toEqual([
      'Practice Cam 21 - Test 1 - Part 1: Beginner Sailing Course Inquiry',
      'Practice Cam 20 - Test 1 - Part 1: Restaurant Recommendations',
    ])
  })

  test('no match offers to clear the filters', async () => {
    renderBrowser()

    search('zzz')
    fireEvent.click(
      await screen.findByRole('button', { name: 'Clear filters' })
    )

    expect(await screen.findByText('Cam 20 (2025)')).toBeTruthy()
    expect(
      (
        screen.getByRole('searchbox', {
          name: 'Search lessons',
        }) as HTMLInputElement
      ).value
    ).toBe('')
  })
})

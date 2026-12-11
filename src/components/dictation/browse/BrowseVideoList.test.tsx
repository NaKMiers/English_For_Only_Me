import { render, screen } from '@testing-library/react'
import { describe, expect, test, vi } from 'vitest'

import { BrowseVideoList, type BrowseVideoItem } from './BrowseVideoList'

vi.mock('next/navigation', () => ({
  usePathname: () => '/dictation',
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}))

function item(
  id: string,
  mediaKind: BrowseVideoItem['mediaKind']
): BrowseVideoItem {
  return {
    completions: 0,
    favorited: true,
    id,
    inProgress: false,
    level: 'B1',
    mediaKind,
    practiceHref: `/dictation/videos/${id}/practice`,
    thumbnailUrl: null,
    title: `Lesson ${id}`,
    youtubeVideoId: null,
  }
}

function titles(container: Element) {
  return [...container.querySelectorAll('li')].map(
    li => li.querySelector('a')?.getAttribute('aria-label') ?? ''
  )
}

describe('BrowseVideoList', () => {
  test('a mixed list shows videos first, then audio, in two groups', () => {
    const { container } = render(
      <BrowseVideoList
        videos={[
          item('a1', 'audio'),
          item('v1', 'youtube'),
          item('a2', 'audio'),
        ]}
      />
    )
    const groups = container.querySelectorAll('[data-media-group]')

    expect([...groups].map(g => g.getAttribute('data-media-group'))).toEqual([
      'video',
      'audio',
    ])
    expect(titles(groups[0])).toEqual(['Practice Lesson v1'])
    expect(titles(groups[1])).toEqual([
      'Practice Lesson a1',
      'Practice Lesson a2',
    ])
    expect(screen.getByRole('heading', { name: /Videos/ })).toBeTruthy()
  })

  test('a list of one kind has no group headings', () => {
    const { container } = render(
      <BrowseVideoList videos={[item('a1', 'audio'), item('a2', 'audio')]} />
    )

    expect(container.querySelector('[data-media-group]')).toBeNull()
    expect(container.querySelectorAll('ul')).toHaveLength(1)
  })

  test('a rail puts videos first and keeps each card its own height', () => {
    const { container } = render(
      <BrowseVideoList
        layout="rail"
        videos={[item('a1', 'audio'), item('v1', 'youtube')]}
      />
    )

    expect(titles(container)).toEqual([
      'Practice Lesson v1',
      'Practice Lesson a1',
    ])
    expect(container.querySelector('ul')?.className).toContain('items-start')
  })

  test('a labelled lesson shows the label as heading, the name under it', () => {
    const { container } = render(
      <BrowseVideoList
        videos={[
          {
            ...item('a1', 'audio'),
            label: 'Cam 21 - Test 1 - Part 1',
            title: 'Beginner Sailing Course Inquiry',
            sentenceCount: 68,
          },
        ]}
      />
    )
    const card = container.querySelector('li')

    // Label first, then the name.
    expect(card?.textContent).toContain(
      'Cam 21 - Test 1 - Part 1Beginner Sailing Course Inquiry'
    )
    expect(screen.getByText('68 sentences')).toBeTruthy()
    expect(titles(container)).toEqual([
      'Practice Cam 21 - Test 1 - Part 1: Beginner Sailing Course Inquiry',
    ])
  })

  test('no sentence count when the lesson has none', () => {
    render(
      <BrowseVideoList
        videos={[{ ...item('v1', 'youtube'), sentenceCount: 0 }]}
      />
    )

    expect(screen.queryByText(/sentence/)).toBeNull()
  })
})

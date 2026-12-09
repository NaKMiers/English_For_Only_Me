import { render, screen } from '@testing-library/react'
import { describe, expect, test, vi } from 'vitest'

vi.mock('@/modules/dictation/content/adminActions', () => ({
  deleteTopicAction: vi.fn(),
  deleteVideoAction: vi.fn(),
  moveVideoAction: vi.fn(),
  removeSectionAction: vi.fn(),
  renameSectionAction: vi.fn(),
  reorderSectionVideosAction: vi.fn(),
  reorderSectionsAction: vi.fn(),
  updateTopicAction: vi.fn(),
  updateVideoLevelAction: vi.fn(),
  uploadTopicThumbnailAction: vi.fn(),
}))

const { AdminTopicCard } = await import('./AdminTopicCard')

function topic(
  overrides: Partial<Parameters<typeof AdminTopicCard>[0]['topic']>
) {
  return {
    id: 't1',
    slug: 'ted',
    title: 'TED',
    description: null,
    thumbnailUrl: null,
    order: 0,
    hasVideoMedia: true,
    videoCount: 78,
    sections: [],
    ungrouped: [],
    ...overrides,
  }
}

describe('AdminTopicCard header', () => {
  test('a video topic counts videos and carries a Video badge', () => {
    render(<AdminTopicCard topic={topic({})} />)

    expect(screen.getByText('78 videos')).toBeTruthy()
    expect(screen.getByText('Video')).toBeTruthy()
    expect(screen.queryByText('Audio')).toBeNull()
  })

  test('an audio topic counts audios and carries an Audio badge', () => {
    render(
      <AdminTopicCard topic={topic({ hasVideoMedia: false, videoCount: 9 })} />
    )

    expect(screen.getByText('9 audios')).toBeTruthy()
    expect(screen.getByText('Audio')).toBeTruthy()
    expect(screen.queryByText('Video')).toBeNull()
  })

  test('shows an empty square when the topic has no picture', () => {
    const { container } = render(<AdminTopicCard topic={topic({})} />)

    expect(
      container
        .querySelector('[data-topic-thumbnail]')
        ?.getAttribute('data-topic-thumbnail')
    ).toBe('empty')
  })
})

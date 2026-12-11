'use server'

import { revalidatePath, updateTag } from 'next/cache'

import {
  getImageFile,
  uploadImageToCloudinary,
} from '@/lib/cloudinary/uploadImage'
import { getMessages } from '@/i18n/server'
import { CACHE_TAGS } from '@/lib/db/catalogCache'
import { connectDatabase } from '@/lib/db/connectDatabase'
import {
  isDictationLevel,
  type DictationLevel,
} from '@/modules/dictation/levels'
import { requireAdmin } from '@/lib/auth/currentUser'

import {
  assignVideos,
  createSection,
  createTopic,
  deleteSection,
  deleteTopic,
  deleteVideo,
  purgeVideo,
  reorderSections,
  reorderTopics,
  reorderVideos,
  restoreVideo,
  updateSection,
  updateTopic,
} from './adminContentRepository'

// Every action re-checks the admin role server-side (never trust the client),
// even though the (admin) layout + proxy already gate the pages.
async function guardAdmin() {
  await requireAdmin()
  await connectDatabase()
}

function revalidateBrowse() {
  // Expire the cached catalog first so the re-render below (and the admin's
  // next public page view) reads the write, not the cached copy.
  updateTag(CACHE_TAGS.dictationCatalog)
  revalidatePath('/dictation')
  revalidatePath('/dictation/no-topic')
  revalidatePath('/admin/dictation')
}

function str(formData: FormData, key: string): string {
  return String(formData.get(key) ?? '').trim()
}

async function topicThumbnailUrl(formData: FormData) {
  const imageFile = getImageFile(formData, 'thumbnailFile')
  if (imageFile) return uploadImageToCloudinary(imageFile)

  return str(formData, 'thumbnailUrl') || null
}

export async function uploadTopicThumbnailAction(formData: FormData) {
  await guardAdmin()

  const imageFile = getImageFile(formData, 'thumbnailFile')
  if (!imageFile)
    return {
      ok: false as const,
      message: (await getMessages()).admin.api.chooseImage,
    }

  const url = await uploadImageToCloudinary(imageFile)
  return { ok: true as const, url }
}

export async function createTopicAction(formData: FormData) {
  await guardAdmin()

  const title = str(formData, 'title')
  if (!title) return

  await createTopic({
    title,
    description: str(formData, 'description') || null,
    thumbnailUrl: await topicThumbnailUrl(formData),
    hasVideoMedia: formData.get('hasVideoMedia') === 'on',
    // order omitted - new topics append; ordering is via drag-to-reorder.
  })

  revalidateBrowse()
}

export async function updateTopicAction(formData: FormData) {
  await guardAdmin()

  const id = str(formData, 'id')
  const title = str(formData, 'title')
  if (!id || !title) return { ok: false as const }

  await updateTopic(id, {
    title,
    description: str(formData, 'description') || null,
    thumbnailUrl: await topicThumbnailUrl(formData),
    hasVideoMedia: formData.get('hasVideoMedia') === 'on',
    // order omitted - managed by drag-to-reorder.
  })

  revalidateBrowse()
  return { ok: true as const }
}

/** Show or hide a topic on the learner's /dictation page. */
export async function setTopicPublicAction(input: {
  topicId: string
  isPublic: boolean
}) {
  await guardAdmin()

  if (!input.topicId || typeof input.isPublic !== 'boolean') return

  await updateTopic(input.topicId, { isPublic: input.isPublic })
  revalidateBrowse()
}

export async function deleteTopicAction(formData: FormData) {
  await guardAdmin()

  const id = str(formData, 'id')
  if (!id) return

  const result = await deleteTopic(id)
  if (result.ok) revalidateBrowse()
}

export async function createSectionAction(formData: FormData) {
  await guardAdmin()

  const topicId = str(formData, 'topicId')
  const title = str(formData, 'title')
  if (!topicId || !title) return

  await createSection(topicId, title)
  revalidateBrowse()
}

/** Reorder topics by their id order (drag-to-reorder). */
export async function reorderTopicsAction(ids: string[]) {
  await guardAdmin()
  await reorderTopics(ids)
  revalidateBrowse()
}

/** Reorder a topic's sections by their id order (drag-to-reorder). */
export async function reorderSectionsAction(ids: string[]) {
  await guardAdmin()
  await reorderSections(ids)
  revalidateBrowse()
}

export async function updateSectionAction(formData: FormData) {
  await guardAdmin()

  const id = str(formData, 'id')
  const title = str(formData, 'title')
  if (!id || !title) return { ok: false as const }

  await updateSection(id, { title })
  revalidateBrowse()
  return { ok: true as const }
}

export async function deleteSectionAction(formData: FormData) {
  await guardAdmin()

  const id = str(formData, 'id')
  if (!id) return

  const result = await deleteSection(id)
  if (result.ok) revalidateBrowse()
}

export async function deleteVideoAction(formData: FormData) {
  await guardAdmin()

  const id = str(formData, 'id')
  if (!id) return

  await deleteVideo(id)
  revalidateBrowse()
}

/** Bring a soft-deleted video back from the trash. */
export async function restoreVideoAction(formData: FormData) {
  await guardAdmin()

  const id = str(formData, 'id')
  if (!id) return

  const result = await restoreVideo(id)
  if (result.ok) revalidateBrowse()
}

/** Permanently delete a video that is already in the trash. */
export async function purgeVideoAction(formData: FormData) {
  await guardAdmin()

  const id = str(formData, 'id')
  if (!id) return

  const result = await purgeVideo(id)
  if (result.ok) revalidateBrowse()
}

/** Reorder videos by their id order (drag-to-reorder). */
export async function reorderVideosAction(ids: string[]) {
  await guardAdmin()
  await reorderVideos(ids)
  revalidateBrowse()
}

/** Remove a video from its section (unassign only - never deletes the video). */
export async function removeVideoFromSectionAction(formData: FormData) {
  await guardAdmin()

  const videoId = str(formData, 'videoId')
  if (!videoId) return

  await assignVideos([videoId], { sectionId: null })
  revalidateBrowse()
}

/**
 * Move one video to a topic + section (drag-and-drop). Sets only topic/section -
 * never the level. Either may be null (no topic / ungrouped).
 */
export async function moveVideoAction(input: {
  videoId: string
  topicId: string | null
  sectionId: string | null
}) {
  await guardAdmin()

  if (!input.videoId) return { ok: false as const }

  await assignVideos([input.videoId], {
    topicId: input.topicId,
    sectionId: input.sectionId,
  })
  revalidateBrowse()

  return { ok: true as const }
}

/** Update a single video's level in place (never touches topic/section). */
export async function updateVideoLevelAction(
  videoId: string,
  level: DictationLevel | null
) {
  await guardAdmin()

  if (!videoId) return
  if (level !== null && !isDictationLevel(level)) return

  await assignVideos([videoId], { level })
  revalidateBrowse()
}

export interface AssignVideosInput {
  videoIds: string[]
  topicId: string | null
  sectionId: string | null
  level: DictationLevel | null
}

/** Assign one or many videos (typed - called from the client video table). */
export async function assignVideosAction(input: AssignVideosInput) {
  await guardAdmin()

  const result = await assignVideos(input.videoIds, {
    topicId: input.topicId,
    sectionId: input.sectionId,
    level: input.level,
  })

  revalidateBrowse()
  return result
}

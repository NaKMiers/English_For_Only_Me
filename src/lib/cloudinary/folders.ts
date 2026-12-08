/**
 * The Cloudinary product environment is shared with other apps (CookMate,
 * Portfolio), so every file this app uploads lives under one root folder.
 *
 * The environment uses FIXED folders: the folder is part of the public id and
 * of the delivery URL. Never move these folders in the Cloudinary console,
 * that renames every file inside and breaks the URLs stored in MongoDB.
 * scripts/moveCloudinaryFolders.ts moved the older top-level folders here.
 */
export const CLOUDINARY_APP_FOLDER = 'english-for-only-me'

export const CLOUDINARY_FOLDERS = {
  dictationAudio: `${CLOUDINARY_APP_FOLDER}/dictation/audio`,
  ieltsAudio: `${CLOUDINARY_APP_FOLDER}/ielts/audio`,
  ieltsImages: `${CLOUDINARY_APP_FOLDER}/ielts/images`,
  topicThumbnails: `${CLOUDINARY_APP_FOLDER}/topic-thumbnails`,
} as const

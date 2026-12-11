import 'server-only'

import {
  model,
  models,
  Schema,
  type InferSchemaType,
  type Model,
} from 'mongoose'

import {
  DICTATION_MEDIA_KINDS,
  type DictationImportStatus,
  type DictationTranscriptStatus,
  type DictationVideoApiRecord,
  type DictationVideoStatus,
} from '@/modules/dictation/types'

export type { DictationTranscriptStatus, DictationVideoStatus }

const DictationVideoSchema = new Schema(
  {
    sourceType: {
      type: String,
      enum: [...DICTATION_MEDIA_KINDS],
      required: true,
      default: 'youtube',
    },
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 240,
    },
    // The series label the source site shows above the title, such as
    // "Cam 21 - Test 1 - Part 1". Null when the lesson has none.
    label: {
      type: String,
      trim: true,
      maxlength: 120,
      default: null,
    },
    // Null for audio lessons. Unique only among string values (partial index
    // below), so any number of audio rows can leave it empty.
    youtubeUrl: {
      type: String,
      trim: true,
      maxlength: 2048,
      default: null,
    },
    // Audio lessons only: the Cloudinary https URL learners stream, and the
    // public id used to delete the file when the lesson is purged.
    audioUrl: {
      type: String,
      trim: true,
      maxlength: 2048,
      default: null,
    },
    audioPublicId: {
      type: String,
      trim: true,
      maxlength: 512,
      default: null,
    },
    sourceUrl: {
      type: String,
      trim: true,
      maxlength: 2048,
      default: null,
    },
    youtubeVideoId: {
      type: String,
      trim: true,
      default: null,
      // Indexed via the partial-unique schema.index() below - not here, to avoid
      // a duplicate-index warning.
    },
    channelTitle: {
      type: String,
      trim: true,
      default: null,
    },
    thumbnailUrl: {
      type: String,
      trim: true,
      default: null,
    },
    durationSeconds: {
      type: Number,
      min: 0,
      default: null,
    },
    defaultLanguage: {
      type: String,
      trim: true,
      required: true,
      default: 'en',
    },
    purpose: {
      type: String,
      enum: ['ielts-listening', 'general-listening', 'shadowing'],
      required: true,
      default: 'ielts-listening',
    },
    status: {
      type: String,
      enum: [
        'draft',
        'needsTranscript',
        'transcriptReady',
        'segmenting',
        'ready',
        'failed',
        'archived',
      ],
      required: true,
      default: 'needsTranscript',
      index: true,
    },
    transcriptStatus: {
      type: String,
      enum: ['none', 'manualNeeded', 'manualAdded'],
      required: true,
      default: 'manualNeeded',
    },
    importStatus: {
      type: String,
      enum: [
        'draft',
        'metadataReady',
        'metadataWarning',
        'metadataReadyEmbedBlocked',
        'metadataFailed',
      ],
      required: true,
      default: 'draft',
    },
    importWarning: {
      type: String,
      trim: true,
      default: null,
    },
    activeTranscriptId: {
      type: Schema.Types.ObjectId,
      ref: 'DictationTranscript',
      default: null,
    },
    sentenceCount: {
      type: Number,
      min: 0,
      required: true,
      default: 0,
    },
    tags: {
      type: [String],
      default: [],
    },
    collections: {
      type: [String],
      default: [],
    },
    // Content hierarchy (Chunk 2). All optional: a video may sit in no topic
    // (no-topic group) and/or no section (ungrouped). Level is per-video CEFR.
    topicId: {
      type: Schema.Types.ObjectId,
      ref: 'DictationTopic',
      default: null,
      index: true,
    },
    sectionId: {
      type: Schema.Types.ObjectId,
      ref: 'DictationSection',
      default: null,
      index: true,
    },
    level: {
      type: String,
      enum: ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'],
      default: null,
      index: true,
    },
    order: {
      type: Number,
      required: true,
      default: 0,
      index: true,
    },
  },
  {
    timestamps: true,
  }
)

DictationVideoSchema.index({ createdAt: -1 })
DictationVideoSchema.index({ topicId: 1, sectionId: 1 })
DictationVideoSchema.index({ order: 1, createdAt: -1 })
// Was a plain unique index before audio lessons; existing databases move to
// the partial one with scripts/migrateDictationAudio.ts.
DictationVideoSchema.index(
  { youtubeUrl: 1 },
  {
    unique: true,
    partialFilterExpression: {
      youtubeUrl: {
        $type: 'string',
      },
    },
  }
)
DictationVideoSchema.index(
  { youtubeVideoId: 1 },
  {
    unique: true,
    partialFilterExpression: {
      youtubeVideoId: {
        $type: 'string',
      },
    },
  }
)

// One lesson per uploaded file, so purging a lesson can never delete a file
// another lesson still streams. Partial: YouTube rows have no public id.
DictationVideoSchema.index(
  { audioPublicId: 1 },
  {
    unique: true,
    partialFilterExpression: {
      audioPublicId: {
        $type: 'string',
      },
    },
  }
)

export type DictationVideoDocument = InferSchemaType<
  typeof DictationVideoSchema
>

export type DictationVideoRecord = DictationVideoApiRecord
export type { DictationImportStatus }

export const DictationVideoModel =
  (models.DictationVideo as Model<DictationVideoDocument> | undefined) ??
  model<DictationVideoDocument>('DictationVideo', DictationVideoSchema)

import { DictationSectionModel } from '@/models/dictation/DictationSectionModel'
import { DictationTopicModel } from '@/models/dictation/DictationTopicModel'

import { sectionKeyFromTitle } from './audioParts'

export interface SectionCatalog {
  topicId: string | null
  /** section key ("cam:21", "recent:1-8", ...) -> section id, for saved ones. */
  sectionByKey: Map<string, string>
}

// The topic and the sections it already has, keyed the way audio parts name
// their section (see sectionKeyFromTitle).
export async function readSectionCatalog(
  topicSlug: string
): Promise<SectionCatalog> {
  const topic = await DictationTopicModel.findOne({ slug: topicSlug })
    .select('_id')
    .lean()

  if (!topic) return { topicId: null, sectionByKey: new Map() }

  const sections = await DictationSectionModel.find({ topicId: topic._id })
    .select('_id title')
    .lean()
  const sectionByKey = new Map<string, string>()

  for (const section of sections) {
    const key = sectionKeyFromTitle(section.title)

    if (!sectionByKey.has(key)) sectionByKey.set(key, String(section._id))
  }

  return { topicId: String(topic._id), sectionByKey }
}

import {
  SkeletonJourney,
  SkeletonPageShell,
} from '@/components/common/PageSkeletons'
import { Skeleton } from '@/components/ui/skeleton'
import { getMessages } from '@/i18n/server'

export default async function Loading() {
  const t = await getMessages()
  const text = t.dictation.landing

  return (
    <SkeletonPageShell
      activeHref="/dictation"
      page={{
        module: 'dictation',
        subtitle: text.descriptionSignedIn,
        title: text.title,
      }}
      subtitle={t.dictation.meta.browseSubtitle}
    >
      <SkeletonJourney
        layout="aside"
        metaphorClassName="h-[70px]"
      />
      {/* The records: a heading and one grid of discs. */}
      <div className="grid gap-3">
        <Skeleton className="rounded-tag h-6 w-28" />
        <div className="grid grid-cols-[repeat(auto-fill,minmax(10rem,1fr))] gap-x-3 gap-y-4 sm:grid-cols-[repeat(auto-fill,minmax(12rem,1fr))]">
          {Array.from({ length: 8 }).map((_, index) => (
            <Skeleton
              className="size-36 justify-self-center rounded-full sm:size-44"
              key={index}
            />
          ))}
        </div>
      </div>
    </SkeletonPageShell>
  )
}

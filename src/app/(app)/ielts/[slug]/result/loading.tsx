import {
  SkeletonBlock,
  SkeletonPageShell,
} from '@/components/common/PageSkeletons'
import { getMessages } from '@/i18n/server'

/** Same shape as the result board: a skill beside the wide overall, twice. */
export default async function Loading() {
  const t = await getMessages()

  return (
    <SkeletonPageShell
      activeHref="/ielts"
      page={{
        breadcrumb: [{ href: '/ielts', label: t.common.modules.ielts.title }],
        module: 'ielts',
        // The test's title lands with the data; a blank keeps the row height.
        subtitle: '\u00a0',
        title: t.ielts.testResult.heading,
      }}
      subtitle={t.ielts.shell.subtitle}
    >
      <div className="grid gap-3 sm:grid-cols-3">
        {['', 'sm:col-span-2', '', 'sm:col-span-2'].map((span, index) => (
          <SkeletonBlock
            className={`h-44 ${span}`}
            key={index}
          />
        ))}
      </div>
    </SkeletonPageShell>
  )
}

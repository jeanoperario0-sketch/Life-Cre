import type { ReactNode } from 'react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { PageHeader } from '@/components/shared/page-header'
import { UnavailableNotice } from '@/components/shared/states'
import { useMember } from '@/app/guards'
import { WaterPanel } from '@/modules/physical-care/water-panel'
import { SleepPanel } from '@/modules/physical-care/sleep-panel'
import { ActivityPanel } from '@/modules/physical-care/activity-panel'
import { MealPanel } from '@/modules/physical-care/meal-panel'
import { RoutinePanel } from '@/modules/physical-care/routine-panel'
import { MoodPanel } from '@/modules/emotional-care/mood-panel'
import { FocusPanel } from '@/modules/mental-care/focus-panel'
import { GratitudePanel } from '@/modules/journal/gratitude-panel'

/**
 * Self-care hub (wireframes §4). Composition screen in F4 so physical-care, emotional-care and journal
 * stay independent (02-module-dependencies §5 rule 3).
 */
export function SelfCarePage() {
  const me = useMember()
  return (
    <>
      <PageHeader title="Self-care" description="Water, sleep, how you feel, and what you're grateful for." />
      <div className="grid gap-4 lg:grid-cols-2">
        <Section id="sc-water" title="Water" description="Tap to add a glass. Edit your goal any time.">
          <WaterPanel me={me} />
        </Section>
        <Section id="sc-mood" title="How you feel" description="A quick check-in. Only you can see it.">
          <MoodPanel me={me} />
        </Section>
        <Section id="sc-sleep" title="Sleep" description="Log when you went to bed and woke up.">
          <SleepPanel me={me} />
        </Section>
        <Section id="sc-gratitude" title="Gratitude" description="Up to three things.">
          <GratitudePanel me={me} />
        </Section>
        <Section id="sc-activity" title="Activity" description="Walks, classes, anything that got you moving.">
          <ActivityPanel me={me} />
        </Section>
        <Section id="sc-meals" title="Meals" description="Short notes about what you ate.">
          <MealPanel me={me} />
        </Section>
        <Section id="sc-routines" title="Routines" description="Checklists for skincare, hygiene and other step-by-step care.">
          <RoutinePanel me={me} />
        </Section>
        <Section id="sc-focus" title="Focus" description="Time a block of focused work. Pauses don't count.">
          <FocusPanel me={me} />
        </Section>
      </div>
      <h2 className="mt-8 mb-3 text-lg font-semibold">Coming in a later release</h2>
      <UnavailableNotice
        title="Reflection, coping activities and learning sessions"
        description="These are planned for a later release and aren't built yet."
      />
    </>
  )
}

function Section({ id, title, description, children }: { id: string; title: string; description: string; children: ReactNode }) {
  return (
    <Card role="region" aria-labelledby={id} className="gap-4 py-5 shadow-raised ring-0">
      <CardHeader className="px-5">
        <CardTitle>
          <h2 id={id} className="font-heading text-lg font-semibold">
            {title}
          </h2>
        </CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent className="px-5">{children}</CardContent>
    </Card>
  )
}

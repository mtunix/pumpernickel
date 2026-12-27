import { useState } from 'react'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { exercisesTabNames, type ExercisesTab as TabName } from '../../app/router.ts'
import { useT } from '../../i18n/index.ts'
import { BandsCard } from './BandsCard.tsx'
import { ExercisesTab } from './ExercisesTab.tsx'
import { GymsCard } from './GymsCard.tsx'
import { KitCard } from './KitCard.tsx'

/**
 * More → Exercises: tabs for the exercises (with the muscle groups and the archive), your bands, your gyms and the
 * equipment you have. The tab is `tab` with `onTabChange` (the app keeps it in the URL), else its own. addGym: Gyms opens
 * with the form for one, if there is none yet.
 */
export function ExercisesPage(props: { tab?: TabName; onTabChange?: (tab: TabName) => void; addGym?: boolean }) {
  const t = useT().exercises.tabs
  const [ownTab, setOwnTab] = useState<TabName>('exercises')
  const setTab = props.onTabChange ?? setOwnTab
  return (
    <Tabs
      value={props.tab ?? ownTab}
      onValueChange={(value) => {
        const next = exercisesTabNames.find((name) => name === value)
        if (next) setTab(next)
      }}
    >
      <TabsList className="w-full">
        {exercisesTabNames.map((name) => (
          <TabsTrigger key={name} value={name}>
            {t[name]}
          </TabsTrigger>
        ))}
      </TabsList>
      <TabsContent value="exercises">
        <ExercisesTab />
      </TabsContent>
      <TabsContent value="bands">
        <BandsCard />
      </TabsContent>
      <TabsContent value="gyms">
        <GymsCard add={props.addGym} />
      </TabsContent>
      <TabsContent value="equipment">
        <KitCard />
      </TabsContent>
    </Tabs>
  )
}

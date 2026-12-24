import { useState } from 'react'
import { CircleAlert } from 'lucide-react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader } from '@/components/ui/card'
import { type Equipment, equipment } from '../../../shared/training/starter/equipment.ts'
import type { AppSettings } from '../../app/app-settings.ts'
import { api } from '../../common/api.ts'
import { usePageData } from '../../common/page-data.ts'
import { useT } from '../../i18n/index.ts'
import { EquipmentChips } from '../EquipmentChips.tsx'

/**
 * The equipment you usually have (More → Exercises; the person's setting equipment), which a swap picks from.
 * Everything until you untick something; everything ticked is stored as such (null), so a kind that comes with a later
 * version is among it.
 */
export function KitCard() {
  const t = useT().exercises.equipment
  const settings = usePageData<Partial<AppSettings>>('/api/settings')
  const [chosen, setChosen] = useState<Equipment[]>() // shown until the server has it
  const kit = chosen ?? settings.data?.equipment ?? equipment

  async function choose(list: Equipment[]) {
    setChosen(list)
    await settings.save(api.put('/api/settings', { equipment: list.length === equipment.length ? null : list }), { answer: true })
    setChosen((last) => (last === list ? undefined : last))
  }

  if (!settings.data) return null // (not all ticked first and then yours)
  return (
    <Card>
      <CardHeader>
        <h2 className="font-heading text-base font-semibold">{t.kit}</h2>
        <CardDescription>{t.kitText}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {settings.error && (
          <Alert variant="destructive">
            <CircleAlert />
            <AlertDescription>{settings.error}</AlertDescription>
          </Alert>
        )}
        <EquipmentChips label={t.kit} list={kit} onChange={choose} />
        <Button variant="outline" size="sm" className="self-start" onClick={() => choose(kit.length === equipment.length ? [] : [...equipment])}>
          {kit.length === equipment.length ? t.nothing : t.all}
        </Button>
      </CardContent>
    </Card>
  )
}

import { CircleAlert } from 'lucide-react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader } from '@/components/ui/card'
import { type Equipment, equipment } from '../../../shared/training/starter/equipment.ts'
import type { AppSettings } from '../../app/app-settings.ts'
import { api } from '../../common/api.ts'
import { usePageData } from '../../common/page-data.ts'
import { useDraft } from '../../common/use-draft.ts'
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
  // A tap is shown at once, and saved after the one before, so the last one counts.
  const { values, set } = useDraft({ kit: settings.data?.equipment ?? null }, ({ kit }) =>
    settings.save(api.put('/api/settings', { equipment: kit }), { answer: true }),
  )
  const kit = values.kit ?? equipment
  const choose = (list: Equipment[]) => set({ kit: list.length === equipment.length ? null : list })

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

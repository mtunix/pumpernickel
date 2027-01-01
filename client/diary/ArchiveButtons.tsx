import { Archive, ArchiveRestore, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useT } from '../i18n/index.ts'

/** What the editor of a saved food, recipe or combo offers beside Save: Archive or Restore, and Delete where it can go for good. */
export function ArchiveButtons(props: { archived: boolean; onArchive: (archived: boolean) => void; onDelete?: () => void }) {
  const t = useT()
  return (
    <>
      <Button type="button" variant="outline" size="lg" className="h-11" onClick={() => props.onArchive(!props.archived)}>
        {props.archived ? (
          <>
            <ArchiveRestore /> {t.foods.restore}
          </>
        ) : (
          <>
            <Archive /> {t.common.archive}
          </>
        )}
      </Button>
      {props.onDelete && (
        <Button type="button" variant="destructive" size="lg" className="h-11" onClick={props.onDelete}>
          <Trash2 /> {t.common.delete}
        </Button>
      )}
    </>
  )
}

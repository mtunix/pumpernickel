import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog'
import { useT } from '../i18n/index.ts'

/** Asks before a button (the child) does what can't be taken back, or what takes something along: title, text and two answers. */
export function ConfirmDialog(props: {
  title: string
  text: string
  confirm: string
  cancel?: string // unset: "Cancel"
  destructive?: boolean
  onConfirm: () => void
  children: React.ReactElement
}) {
  const t = useT()
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>{props.children}</AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{props.title}</AlertDialogTitle>
          <AlertDialogDescription>{props.text}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{props.cancel ?? t.common.cancel}</AlertDialogCancel>
          <AlertDialogAction variant={props.destructive ? 'destructive' : 'default'} onClick={props.onConfirm}>
            {props.confirm}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

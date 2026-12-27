import { useRef } from 'react'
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

/**
 * Asks before a button (the child) does what can't be taken back, or what takes something along: title, text and two
 * answers. A yes counts once each time it is opened: it can be tapped again while it fades out.
 */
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
  const confirmed = useRef(false)

  function confirm() {
    if (confirmed.current) return
    confirmed.current = true
    props.onConfirm()
  }

  return (
    <AlertDialog onOpenChange={(open) => open && (confirmed.current = false)}>
      <AlertDialogTrigger asChild>{props.children}</AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{props.title}</AlertDialogTitle>
          <AlertDialogDescription>{props.text}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{props.cancel ?? t.common.cancel}</AlertDialogCancel>
          <AlertDialogAction variant={props.destructive ? 'destructive' : 'default'} onClick={confirm}>
            {props.confirm}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

import { cn } from '@/lib/utils'
import { bandOutline } from './bands.ts'

/**
 * A colour as a dot (a band's, a gym's): its own colour in every theme, with an outline in the text colour so it always
 * shows. Without a fill (one not known on this phone) it is the outline only.
 */
export function Swatch({ fill, className, ...props }: { fill: string | undefined; className?: string } & React.ComponentProps<'span'>) {
  return (
    <span
      aria-hidden
      className={cn('size-4 shrink-0 rounded-full border', className)}
      style={{
        backgroundColor: fill ?? 'transparent',
        borderColor: `color-mix(in srgb, var(--foreground) ${bandOutline * 100}%, transparent)`,
      }}
      {...props}
    />
  )
}

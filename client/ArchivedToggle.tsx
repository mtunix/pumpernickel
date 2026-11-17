/** Active / Archived switch above the lists of More → Foods. */
export function ArchivedToggle(props: { value: boolean; onChange: (archived: boolean) => void }) {
  return (
    <div role="radiogroup" aria-label="Show" className="grid grid-cols-2 gap-1 self-start rounded-lg bg-background p-1">
      {[false, true].map((value) => (
        <button
          key={String(value)}
          type="button"
          role="radio"
          aria-checked={props.value === value}
          onClick={() => props.onChange(value)}
          className="min-h-8 rounded-md px-3 text-sm font-medium text-muted-foreground aria-checked:bg-muted aria-checked:text-foreground"
        >
          {value ? 'Archived' : 'Active'}
        </button>
      ))}
    </div>
  )
}

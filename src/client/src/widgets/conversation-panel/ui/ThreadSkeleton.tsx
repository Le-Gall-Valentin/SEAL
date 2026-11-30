/**
 * Maquette Etats : squelette du fil, sans scintillement quand les animations sont réduites. Avec `label`, il s'annonce ;
 * sans, il fait partie d'un squelette qui s'annonce déjà.
 */
export function ThreadSkeleton({ label }: { readonly label?: string | undefined }) {
  const block = 'bg-sunken motion-safe:animate-pulse'
  return (
    <div
      {...(label === undefined ? {} : { role: 'img', 'aria-label': label })}
      className="flex min-h-0 flex-1 flex-col gap-2.5 px-5 py-4"
    >
      <span className={`h-9.5 w-[46%] self-start rounded-[4px_16px_16px_16px] ${block}`} />
      <span className="h-9.5 w-[34%] self-end rounded-[16px_4px_16px_16px] bg-accent-soft motion-safe:animate-pulse" />
      <span className={`h-13 w-[58%] self-start rounded-[4px_16px_16px_16px] ${block}`} />
    </div>
  )
}

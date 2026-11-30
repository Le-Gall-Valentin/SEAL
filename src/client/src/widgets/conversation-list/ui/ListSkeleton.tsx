/** Lignes du squelette d'Etats : largeur du nom, de l'aperçu et de l'heure. */
const SKELETON_ROWS = [
  { name: 'w-[52%]', preview: 'w-[84%]', time: 'w-8' },
  { name: 'w-[38%]', preview: 'w-[72%]', time: 'w-6.5' },
  { name: 'w-[60%]', preview: 'w-[66%]', time: 'w-7.5' },
] as const

/** Etats : squelette de la liste, sans scintillement quand les animations sont réduites. */
export function ListSkeleton({ label }: { readonly label: string }) {
  const block = 'rounded-md bg-sunken motion-safe:animate-pulse'
  return (
    <div role="img" aria-label={label} className="flex flex-col gap-2 px-3 py-0.5">
      {SKELETON_ROWS.map((row) => (
        <div key={row.name} className="flex h-14 flex-none items-center gap-3 px-1.5">
          <span className="size-10 flex-none rounded-full bg-sunken motion-safe:animate-pulse" />
          <span className="flex flex-1 flex-col gap-2">
            <span className={`h-2.75 ${row.name} ${block}`} />
            <span className={`h-2.25 ${row.preview} ${block}`} />
          </span>
          <span className={`mt-3.75 h-2.25 flex-none self-start ${row.time} ${block}`} />
        </div>
      ))}
    </div>
  )
}

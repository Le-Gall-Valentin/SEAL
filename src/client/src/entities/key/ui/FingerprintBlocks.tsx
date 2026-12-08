import { fingerprintBlocks } from '../model/fingerprint'

/**
 * KEY-10, KEY-52 : les 64 chiffres d'une empreinte en 16 blocs de 4, sur 4 colonnes, en police monospace (composant
 * Empreinte, Securite-Ordinateur, Parametres-Tablette). `label` nomme la grille quand elle est seule.
 */
export function FingerprintBlocks({
  fingerprint,
  label,
}: {
  readonly fingerprint: string
  readonly label?: string
}) {
  return (
    <div
      role={label === undefined ? undefined : 'group'}
      aria-label={label}
      translate="no"
      className="grid grid-cols-[repeat(4,auto)] justify-start gap-x-3 gap-y-0.5 font-mono text-[13px] leading-[1.6] text-ink-2 tabular-nums"
    >
      {fingerprintBlocks(fingerprint).map((block, index) => (
        // Les 16 blocs sont fixes et ordonnés : leur rang est leur identité.
        <span key={index}>{block}</span>
      ))}
    </div>
  )
}

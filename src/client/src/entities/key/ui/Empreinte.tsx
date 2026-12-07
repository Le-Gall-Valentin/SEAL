import { useMessages } from '@/shared/i18n'
import { keyMessages } from '../i18n'
import {
  type FingerprintCell,
  fingerprintBlocks,
  fingerprintCells,
  fingerprintLabel,
} from '../model/fingerprint'

/**
 * Tailles du composant Empreinte de la maquette : marge max(2, 10 %), rayon 22 %, écart aux blocs max(12, 20 %), en
 * pixels arrondis. 16 : en-tête d'une directe (Conv-Telephone-Fil) ; 20 : panneau de marque ; 30 : membres d'un groupe ;
 * 40 : fiche du téléphone (Parametres-Telephone) ; 64 et 88 : Securite-Ordinateur ; 96 : Parametres-Tablette.
 */
const SIZES = {
  16: { image: 'size-4 p-0.5 rounded-[4px]', gap: 'gap-3' },
  20: { image: 'size-5 p-0.5 rounded-sm', gap: 'gap-3' },
  30: { image: 'size-7.5 p-0.75 rounded-[7px]', gap: 'gap-3' },
  40: { image: 'size-10 p-1 rounded-[9px]', gap: 'gap-3' },
  64: { image: 'size-16 p-1.5 rounded-[14px]', gap: 'gap-[13px]' },
  88: { image: 'size-22 p-[9px] rounded-[19px]', gap: 'gap-[18px]' },
  96: { image: 'size-24 p-2.5 rounded-[21px]', gap: 'gap-[19px]' },
} as const

const COLORS: Record<FingerprintCell['color'], string> = {
  a: 'bg-fp-a',
  b: 'bg-fp-b',
  c: 'bg-fp-c',
}

const SHAPES: Record<FingerprintCell['shape'], string> = {
  'top-left': 'rounded-tl-[100%]',
  'top-right': 'rounded-tr-[100%]',
  'bottom-right': 'rounded-br-[100%]',
  'bottom-left': 'rounded-bl-[100%]',
  dot: 'rounded-[50%] scale-60',
}

interface EmpreinteProps {
  /** Empreinte en hexadécimal (KEY-52). */
  readonly fingerprint: string
  readonly size: keyof typeof SIZES
  /** Les 64 chiffres en 16 blocs de 4, à droite du motif (texte de la maquette). */
  readonly blocks?: boolean
}

/** KEY-52 : motif 4 × 4 de l'empreinte d'une clé, et ses 16 blocs (composant Empreinte de la maquette). */
export function Empreinte({ fingerprint, size, blocks = false }: EmpreinteProps) {
  const t = useMessages(keyMessages)
  const image = (
    <div
      role="img"
      aria-label={t('fingerprint', { fingerprint: fingerprintLabel(fingerprint) })}
      className={`grid flex-none grid-cols-4 grid-rows-4 bg-fp-bg ${SIZES[size].image}`}
    >
      {fingerprintCells(fingerprint).map((cell, index) => (
        // Les 16 cases sont fixes et ordonnées : leur rang est leur identité.
        <div key={index} className={`${COLORS[cell.color]} ${SHAPES[cell.shape]}`} />
      ))}
    </div>
  )
  if (!blocks) {
    return image
  }
  return (
    <div className={`flex items-center font-mono text-ink-2 ${SIZES[size].gap}`}>
      {image}
      <div
        translate="no"
        className="grid grid-cols-[repeat(4,auto)] justify-start gap-x-3 gap-y-0.5 text-[13px] leading-[1.6] tabular-nums"
      >
        {fingerprintBlocks(fingerprint).map((block, index) => (
          // Les 16 blocs sont fixes et ordonnés : leur rang est leur identité.
          <span key={index}>{block}</span>
        ))}
      </div>
    </div>
  )
}

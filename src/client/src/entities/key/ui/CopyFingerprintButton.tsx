import { CopyIcon } from '@/shared/ui'
import { fingerprintBlocks } from '../model/fingerprint'

interface CopyFingerprintButtonProps {
  readonly fingerprint: string
  /** Nom accessible du bouton, celui de l'écran qui le montre. */
  readonly label: string
  /** 19 dans Parametres-Tablette, 18 dans Securite-Ordinateur. */
  readonly iconSize?: number
  readonly className: string
}

/** KEY-10, KEY-52 : copie l'empreinte en 16 blocs séparés par une espace, comme l'écran les montre. */
export function CopyFingerprintButton({
  fingerprint,
  label,
  iconSize,
  className,
}: CopyFingerprintButtonProps) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={() => {
        // A10 : un refus du presse-papiers ne change rien à l'écran.
        void navigator.clipboard
          .writeText(fingerprintBlocks(fingerprint).join(' '))
          .catch(() => undefined)
      }}
      className={className}
    >
      <CopyIcon size={iconSize} />
    </button>
  )
}

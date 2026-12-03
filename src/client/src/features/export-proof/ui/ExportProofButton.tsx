import { useState } from 'react'
import type { MessageView } from '@/entities/message'
import { useMessages } from '@/shared/i18n'
import { exportProofMessages } from '../i18n'
import { useExportProof } from '../model/useExportProof'

interface ExportProofButtonProps {
  readonly conversationId: string
  readonly me: string
  readonly view: MessageView
}

/** NR-06, ADR 0049 (décision 14) : « Exporter une preuve », dans la carte « Message scellé » d'un message vérifié. */
export function ExportProofButton({ conversationId, me, view }: ExportProofButtonProps) {
  const t = useMessages(exportProofMessages)
  const exportProof = useExportProof(conversationId, me)
  const [busy, setBusy] = useState(false)
  return (
    <button
      type="button"
      aria-busy={busy}
      onClick={() => {
        if (busy) {
          return
        }
        setBusy(true)
        // Échec fermé : une preuve impossible ne produit aucun fichier.
        void exportProof(view)
          .catch(() => undefined)
          .finally(() => {
            setBusy(false)
          })
      }}
      className="mt-1 cursor-pointer self-start rounded-md border border-bg/40 px-2.5 py-1 text-[12.5px] font-semibold text-bg hover:bg-bg/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bg"
    >
      {t('exportProof')}
    </button>
  )
}

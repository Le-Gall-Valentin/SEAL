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

/**
 * NR-06, ADR 0049 (décisions 14 et 20) : « Exporter une preuve », dans la carte « Message scellé » d'un message vérifié.
 * Un export impossible ne produit aucun fichier (échec fermé) et s'annonce dans la carte.
 */
export function ExportProofButton({ conversationId, me, view }: ExportProofButtonProps) {
  const t = useMessages(exportProofMessages)
  const exportProof = useExportProof(conversationId, me)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  return (
    <div className="flex flex-col items-start">
      <button
        type="button"
        aria-busy={busy}
        onClick={() => {
          if (busy) {
            return
          }
          setBusy(true)
          setFailed(false)
          void exportProof(view)
            .catch(() => {
              setFailed(true)
            })
            .finally(() => {
              setBusy(false)
            })
        }}
        className="mt-1 cursor-pointer rounded-md border border-bg/40 px-2.5 py-1 text-[12.5px] font-semibold text-bg hover:bg-bg/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bg"
      >
        {t('exportProof')}
      </button>
      <p role="status" className="m-0 mt-1.5 text-[12.5px] empty:mt-0">
        {failed ? t('exportFailed') : ''}
      </p>
    </div>
  )
}

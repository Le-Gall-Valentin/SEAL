import { useMessages } from '@/shared/i18n'
import { Sceau } from '@/shared/ui'
import { conversationPanelMessages } from '../i18n'

/**
 * GRP-13, ADR 0051 (décision 11) : en tête du fil, l'alerte d'un groupe dont la liste des membres ne découle pas du
 * journal signé ; rouge, sur le modèle de « Signature invalide » (maquette Etats-Conversations).
 */
export function GroupIntegrityAlert() {
  const t = useMessages(conversationPanelMessages)
  return (
    <div
      role="alert"
      className="mx-4 mt-3 flex flex-none flex-col gap-1.5 rounded-[14px] border border-danger-line bg-danger-soft px-3.5 py-3 text-[13px] leading-[1.4]"
    >
      <span className="flex items-center gap-2 text-[14px] font-bold text-danger">
        <Sceau variant="failed" size={16} decorative />
        {t('groupCompromisedTitle')}
      </span>
      <span className="text-ink-2">{t('groupCompromisedText')}</span>
    </div>
  )
}

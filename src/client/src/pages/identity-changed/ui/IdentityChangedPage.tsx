import { EraseKeysButton } from '@/features/logout'
import { useMessages } from '@/shared/i18n'
import { BlockedPage } from '@/widgets/blocked-page'
import { identityChangedPageMessages } from '../i18n'

/**
 * KEY-33, 16.1 : le certificat du serveur porte une autre clé d'identité que celle de l'appareil (substitution de clé,
 * ou réinitialisation faite ailleurs). L'application est bloquée, sur le modèle de KEY-11 (ADR 0029, point 5) ; après
 * une réinitialisation faite ailleurs, effacer les clés de l'appareil (KEY-42) est l'issue (ADR 0061, décision 6).
 */
export function IdentityChangedPage() {
  const t = useMessages(identityChangedPageMessages)
  return (
    <BlockedPage
      title={t('title')}
      text={t('text')}
      firstAction={<EraseKeysButton variant="list" />}
    />
  )
}

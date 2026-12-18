import type { KeyOwner } from '@/entities/keyring'
import { EraseKeysButton } from '@/features/logout'
import { useMessages } from '@/shared/i18n'
import { BlockedPage } from '@/widgets/blocked-page'
import { identityChangedPageMessages } from '../i18n'
import { useIdentityReset } from '../model/useIdentityReset'

/**
 * KEY-33, 16.1 : le certificat du serveur porte une autre clé d'identité que celle de l'appareil. L'application est
 * bloquée, sur le modèle de KEY-11 (ADR 0029, point 5). Effacer les clés de l'appareil (KEY-42) n'est offert qu'après
 * une réinitialisation attestée, jamais devant une substitution de clé (ADR 0061, décisions 6 et 11).
 */
export function IdentityChangedPage({ owner }: { readonly owner: KeyOwner }) {
  const t = useMessages(identityChangedPageMessages)
  const reset = useIdentityReset(owner)
  return (
    <BlockedPage
      title={t('title')}
      text={reset ? t('textReset') : t('text')}
      firstAction={reset ? <EraseKeysButton variant="outlined" /> : undefined}
    />
  )
}

import { LogoutButton } from '@/features/logout'
import { useMessages } from '@/shared/i18n'
import { StateCard, StatePage } from '@/shared/ui'
import { certificateUnloggedPageMessages } from '../i18n'

/**
 * KEY-15, ADR 0059 (décision 7) : le certificat de l'appareil manque au journal de transparence, ou le journal a été
 * réécrit. SEAL est bloqué comme pour une Autorité changée (KEY-11), sans autre issue que la déconnexion.
 */
export function CertificateUnloggedPage() {
  const t = useMessages(certificateUnloggedPageMessages)
  return (
    <StatePage>
      <StateCard
        heading="h1"
        title={t('title')}
        text={t('text')}
        actions={<LogoutButton variant="outlined" />}
      />
    </StatePage>
  )
}

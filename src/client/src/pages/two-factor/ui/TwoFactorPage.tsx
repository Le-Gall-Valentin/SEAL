import { LogoutButton } from '@/features/logout'
import { TotpLoginPanel } from '@/features/totp-login'
import { useMessages } from '@/shared/i18n'
import { AuthLayout } from '@/widgets/auth-layout'
import { twoFactorPageMessages } from '../i18n'

/**
 * Écran Verification-2FA (AUTH-24, ADR 0055 décision 3), réservé à la session qui attend le code TOTP, après le mot de
 * passe comme après un retour OAuth. « Se déconnecter » lui donne une issue, comme à Verification-Courriel (ADR 0055,
 * décision 6).
 */
export function TwoFactorPage() {
  const t = useMessages(twoFactorPageMessages)
  return (
    <AuthLayout variant="neutral">
      <div className="flex flex-col gap-4.5">
        <header className="flex flex-col gap-1.5">
          <h1 className="m-0 text-[26px] leading-[1.15] font-bold tracking-[-0.02em]">
            {t('title')}
          </h1>
          <p className="m-0 leading-[1.45] text-ink-3">{t('instruction')}</p>
        </header>
        <TotpLoginPanel />
        <LogoutButton />
      </div>
    </AuthLayout>
  )
}

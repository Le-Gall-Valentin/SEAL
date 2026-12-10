import { defineMessages } from '@/shared/i18n'

// Verification-2FA.
export const twoFactorPageMessages = defineMessages({
  fr: {
    title: 'Double authentification',
    instruction: 'Saisissez le code à 6 chiffres de votre application d’authentification.',
    // Verification-2FA, état « code de secours » (ADR 0055, décision 14).
    recoveryInstruction: 'Saisissez l’un de vos codes de secours.',
  },
  en: {
    title: 'Two-factor authentication',
    instruction: 'Enter the 6-digit code from your authenticator app.',
    recoveryInstruction: 'Enter one of your recovery codes.',
  },
})

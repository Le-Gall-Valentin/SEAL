import { defineMessages } from '@/shared/i18n'

// Verification-2FA.
export const twoFactorPageMessages = defineMessages({
  fr: {
    title: 'Double authentification',
    instruction: 'Saisissez le code à 6 chiffres de votre application d’authentification.',
    // ADR 0055 (décision 14) : texte à ajouter à la maquette.
    recoveryInstruction: 'Saisissez l’un de vos codes de secours.',
  },
})

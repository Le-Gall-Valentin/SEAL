import { defineMessages } from '@/shared/i18n'

// Verification-2FA ; erreurs reprises de Verification-Courriel (ADR 0055, décision 6).
export const totpLoginMessages = defineMessages({
  fr: {
    code: 'Code d’authentification',
    codeBox: 'Code d’authentification — {index}/6',
    submit: 'Vérifier',
    useRecovery: 'Utiliser un code de secours',
    // Verification-2FA, état « code de secours » (ADR 0055, décision 14).
    useApp: 'Utiliser l’application d’authentification',
    recoveryCode: 'Code de secours',
    recoveryFormat: 'XXXX-XXXX-XXXX-XXXX',
    recoveryHintStart: 'Les codes de secours ont la forme',
    recoveryHintEnd: 'et ne servent qu’une fois chacun.',
    invalidCode: 'Code incorrect.',
  },
})

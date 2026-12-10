import { defineMessages } from '@/shared/i18n'

// Composants Phoque et Sceau de la maquette, et logo des écrans d'authentification.
export const brandMessages = defineMessages({
  fr: {
    wordmark: 'seal',
    phoqueWaving: 'Le phoque SEAL vous salue',
    phoqueNeutral: 'Le phoque SEAL',
    phoqueSearching: 'Le phoque SEAL cherche',
    phoqueSleeping: 'Le phoque SEAL dort',
    sealVerified: 'Signature vérifiée',
    sealPending: 'Vérification en cours',
    sealChanged: 'Clé modifiée',
    sealFailed: 'Signature invalide',
  },
  en: {
    wordmark: 'seal',
    phoqueWaving: 'The SEAL seal waves at you',
    phoqueNeutral: 'The SEAL seal',
    phoqueSearching: 'The SEAL seal is searching',
    phoqueSleeping: 'The SEAL seal is asleep',
    sealVerified: 'Signature verified',
    sealPending: 'Verifying',
    sealChanged: 'Key changed',
    sealFailed: 'Invalid signature',
  },
})

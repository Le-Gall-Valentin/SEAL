import { defineMessages } from '@/shared/i18n'

// ACC-05 : textes de l'ADR 0056 (décision 4), absents de la maquette et à y ajouter.
export const lockScreenMessages = defineMessages({
  fr: {
    title: 'SEAL est verrouillé',
    text: 'Confirmez votre identité pour reprendre.',
    unlock: 'Déverrouiller',
  },
  en: {
    title: 'SEAL is locked',
    text: 'Confirm your identity to resume.',
    unlock: 'Unlock',
  },
})

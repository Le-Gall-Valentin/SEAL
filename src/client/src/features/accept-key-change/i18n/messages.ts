import { defineMessages } from '@/shared/i18n'

// Maquette Etats-Securite, état key_changed (KEY-51, KEY-52).
export const acceptKeyChangeMessages = defineMessages({
  fr: {
    changed: 'La clé de {name} a changé',
    // ADR 0048, décisions 11 et 12.
    changedFormer: 'La clé d’un ancien membre a changé',
    compare: 'Comparer les empreintes',
    accept: 'Accepter',
    stale: 'Cette clé n’est plus celle en attente.',
  },
  en: {
    changed: '{name}’s key has changed',
    changedFormer: 'A former member’s key has changed',
    compare: 'Compare fingerprints',
    accept: 'Accept',
    stale: 'This key is no longer the pending one.',
  },
})

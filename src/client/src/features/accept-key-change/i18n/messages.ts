import { defineMessages } from '@/shared/i18n'

// Maquette Etats-Securite, état key_changed (KEY-51) ; « Comparer les empreintes » attend KEY-52 (ADR 0048).
export const acceptKeyChangeMessages = defineMessages({
  fr: {
    changed: 'La clé de {name} a changé',
    // ADR 0048, décisions 11 et 12.
    changedFormer: 'La clé d’un ancien membre a changé',
    accept: 'Accepter',
    stale: 'Cette clé n’est plus celle en attente.',
  },
})

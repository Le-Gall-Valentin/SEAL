import { defineMessages } from '@/shared/i18n'

// Maquette Etats-Securite, état key_changed (KEY-51) ; « Comparer les empreintes » attend KEY-52 (ADR 0048).
export const acceptKeyChangeMessages = defineMessages({
  fr: {
    changed: 'La clé de {name} a changé',
    accept: 'Accepter',
  },
})

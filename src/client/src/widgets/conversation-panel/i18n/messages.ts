import { defineMessages } from '@/shared/i18n'

// Maquettes Conv-Ordinateur, Conv-Telephone-Fil et Etats ; fil vide, annonce GRP-05 et squelette : ADR 0041 (point 4).
export const conversationPanelMessages = defineMessages({
  fr: {
    info: 'Infos du groupe',
    back: 'Retour',
    you: 'vous',
    emptyTitle: 'Aucun message',
    emptyText: 'Les messages de cette conversation apparaîtront ici.',
    arrival: 'Vous ne voyez que les messages envoyés depuis votre arrivée dans le groupe.',
    sealedTitle: 'Vos conversations sont scellées',
    sealedText: 'Choisissez une conversation, ou commencez-en une nouvelle avec un ami.',
    newConversation: 'Nouvelle conversation',
    loading: 'Fil de messages en cours de chargement',
    // Maquettes Conv-Ordinateur et Conv-Telephone-Fil (CNV-05, 7.5).
    threadLabel: 'Messages avec {title}',
    composeGroup: 'Écrire dans {name}…',
    composeDirect: 'Écrire à {name}…',
    // Maquette Conv-Ordinateur, KEY-51 (ADR 0048, décision 11).
    keyReset:
      '{name} a réinitialisé son identité : sa clé a changé. Ses messages portent un sceau ambre tant que vous n’avez pas vérifié ou accepté sa nouvelle clé.',
  },
})

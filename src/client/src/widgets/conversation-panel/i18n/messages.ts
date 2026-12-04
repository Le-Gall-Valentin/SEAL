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
    // GRP-13, ADR 0051 (décision 11) : textes ajoutés à la maquette Etats-Conversations.
    groupCompromisedTitle: 'Intégrité du groupe compromise',
    groupCompromisedText:
      'La liste des membres ne correspond pas au journal signé du groupe. L’envoi est bloqué pour protéger vos messages.',
    groupCompromisedComposer: 'Envoi bloqué : intégrité du groupe compromise',
    // ADR 0052 (décision 3) : le refus d'envoi existant (ADR 0048, décision 2), pour une clé changée dans le journal.
    groupKeyChangedComposer: 'La clé de {name} a changé : acceptez-la avant d’écrire.',
    keyReset:
      '{name} a réinitialisé son identité : sa clé a changé. Ses messages portent un sceau ambre tant que vous n’avez pas vérifié ou accepté sa nouvelle clé.',
  },
})

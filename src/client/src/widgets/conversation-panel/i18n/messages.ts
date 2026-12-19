import { defineMessages } from '@/shared/i18n'

// Maquettes Conv-Ordinateur, Conv-Telephone-Fil et Etats ; fil vide, annonce GRP-05 et squelette : ADR 0041 (point 4).
export const conversationPanelMessages = defineMessages({
  fr: {
    info: 'Infos du groupe',
    back: 'Retour',
    you: 'vous',
    youAlone: 'Vous',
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
    // GRP-13, ADR 0051 (décision 11) : textes ajoutés à la maquette Etats-Conversations.
    groupCompromisedTitle: 'Intégrité du groupe compromise',
    groupCompromisedText:
      'La liste des membres ne correspond pas au journal signé du groupe. L’envoi est bloqué pour protéger vos messages.',
    groupCompromisedComposer: 'Envoi bloqué : intégrité du groupe compromise',
    // CNV-09, maquettes Conv-Ordinateur et Signes : la bulle de frappe, nommée par le prénom.
    typing: '{name} écrit',
    // CNV-07, ADR 0056 (décision 9) : le composeur d'un groupe quitté ; texte à ajouter à la maquette.
    leftGroup: 'Vous avez quitté ce groupe. Vous pouvez relire les messages d’avant votre départ.',
    // ACC-07, ADR 0061 (décision 8) : la directe d'un compte supprimé, relue sans composeur (Etats-Conversations).
    deletedDirect: 'Cette conversation n’est plus disponible.',
    // CNV-07, ADR 0061 (décision 7) : retiré par l'administrateur (REMOVE du journal) ; texte à ajouter à la maquette.
    removedFromGroup:
      'Vous avez été retiré de ce groupe. Vous pouvez relire les messages d’avant votre départ.',
    // Maquette Conv-Ordinateur, KEY-51 (ADR 0048, décision 11).
    // Maquettes Conv-Ordinateur, Etats-Securite et Conv-Telephone-Fil (KEY-52, ADR 0054 décision 6).
    compare: 'Comparer les empreintes',
    keyVerified: 'Clé vérifiée',
    keyUnverified: 'Clé non vérifiée',
    keyChanged: 'Clé modifiée',
    keyVerifiedLabel: 'Clé de {name} vérifiée — comparer les empreintes',
    keyUnverifiedLabel: 'Clé de {name} non vérifiée — comparer les empreintes',
    keyChangedLabel: 'Clé de {name} modifiée — comparer les empreintes',
    keyReset:
      '{name} a réinitialisé son identité : sa clé a changé. Ses messages portent un sceau ambre tant que vous n’avez pas vérifié ou accepté sa nouvelle clé.',
  },
  en: {
    info: 'Group info',
    back: 'Back',
    you: 'you',
    youAlone: 'You',
    emptyTitle: 'No messages',
    emptyText: 'Messages in this conversation will appear here.',
    arrival: 'You only see messages sent since you joined the group.',
    sealedTitle: 'Your conversations are sealed',
    sealedText: 'Choose a conversation, or start a new one with a friend.',
    newConversation: 'New conversation',
    loading: 'Loading the message thread',
    threadLabel: 'Messages with {title}',
    composeGroup: 'Write in {name}…',
    composeDirect: 'Write to {name}…',
    groupCompromisedTitle: 'Group integrity compromised',
    groupCompromisedText:
      'The member list does not match the group’s signed log. Sending is blocked to protect your messages.',
    groupCompromisedComposer: 'Sending blocked: group integrity compromised',
    typing: '{name} is typing',
    leftGroup: 'You left this group. You can reread the messages from before you left.',
    deletedDirect: 'This conversation is no longer available.',
    removedFromGroup:
      'You were removed from this group. You can reread the messages from before you left.',
    compare: 'Compare fingerprints',
    keyVerified: 'Key verified',
    keyUnverified: 'Key not verified',
    keyChanged: 'Key changed',
    keyVerifiedLabel: '{name}’s key verified — compare fingerprints',
    keyUnverifiedLabel: '{name}’s key not verified — compare fingerprints',
    keyChangedLabel: '{name}’s key changed — compare fingerprints',
    keyReset:
      '{name} reset their identity: their key has changed. Their messages carry an amber seal until you verify or accept their new key.',
  },
})

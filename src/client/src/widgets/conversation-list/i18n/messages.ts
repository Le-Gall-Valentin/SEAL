import { defineMessages } from '@/shared/i18n'

// Maquettes Conv-Ordinateur, Conv-Tablette, Conv-Telephone-Liste et Etats (CNV-04, CNV-10).
export const conversationListMessages = defineMessages({
  fr: {
    title: 'Conversations',
    list: 'Liste des conversations',
    newShort: 'Nouvelle',
    newConversation: 'Nouvelle conversation',
    search: 'Rechercher une conversation',
    searchShort: 'Rechercher',
    loading: 'Liste et fil de messages en cours de chargement',
    emptyTitle: 'Aucune conversation',
    emptyText: 'Écrivez à un ami pour commencer. Tout sera chiffré de bout en bout.',
    noMatchTitle: 'Aucun résultat',
    noMatch: 'Aucune conversation ne correspond à « {query} ».',
    clearSearch: 'Effacer la recherche',
    // CNV-04, aperçus (maquette Conv-Ordinateur ; textes absents de la maquette : ADR 0048, décision 2).
    previewYou: 'Vous :',
    previewTheirs: '{name} : {text}',
    previewPending: 'Vérification en cours',
    previewKeyChanged: 'Clé modifiée — à vérifier',
    previewSignatureInvalid: 'Signature invalide',
    previewIntegrity: 'Message altéré',
    // GRP-13, ADR 0051 (décision 11) : aperçu d'un groupe dont le journal signé ne tient pas.
    previewGroupCompromised: 'Intégrité compromise',
    previewUndecryptable: 'Message illisible sur cet appareil',
    // CNV-09, maquettes Conv-Ordinateur et Conv-Telephone-Liste.
    previewTyping: 'écrit…',
  },
  en: {
    title: 'Conversations',
    list: 'Conversation list',
    newShort: 'New',
    newConversation: 'New conversation',
    search: 'Search for a conversation',
    searchShort: 'Search',
    loading: 'Loading the list and the message thread',
    emptyTitle: 'No conversations',
    emptyText: 'Write to a friend to start. Everything will be end-to-end encrypted.',
    noMatchTitle: 'No results',
    noMatch: 'No conversation matches “{query}”.',
    clearSearch: 'Clear search',
    previewYou: 'You:',
    previewTheirs: '{name}: {text}',
    previewPending: 'Verifying',
    previewKeyChanged: 'Key changed — to verify',
    previewSignatureInvalid: 'Invalid signature',
    previewIntegrity: 'Altered message',
    previewGroupCompromised: 'Integrity compromised',
    previewUndecryptable: 'Message unreadable on this device',
    previewTyping: 'typing…',
  },
})

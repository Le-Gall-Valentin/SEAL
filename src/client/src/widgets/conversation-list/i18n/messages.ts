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
  },
})

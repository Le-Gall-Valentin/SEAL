import { defineMessages } from '@/shared/i18n'

// Amis-Tablette (boutons, pastille) ; noms accessibles et invitation close : ADR 0038, point 2.
export const answerFriendRequestMessages = defineMessages({
  fr: {
    accept: 'Accepter',
    decline: 'Refuser',
    // FRD-12, ADR 0056 (décision 12) : bloquer l'émetteur d'une invitation reçue.
    block: 'Bloquer',
    blockLabel: 'Bloquer — {name}',
    revoke: 'Révoquer',
    pending: 'En attente',
    acceptLabel: 'Accepter — {name}',
    declineLabel: 'Refuser — {name}',
    revokeLabel: 'Révoquer — {username}',
    gone: 'Cette invitation n’existe plus.',
  },
  en: {
    accept: 'Accept',
    decline: 'Decline',
    block: 'Block',
    blockLabel: 'Block — {name}',
    revoke: 'Revoke',
    pending: 'Pending',
    acceptLabel: 'Accept — {name}',
    declineLabel: 'Decline — {name}',
    revokeLabel: 'Revoke — {username}',
    gone: 'This invitation no longer exists.',
  },
})

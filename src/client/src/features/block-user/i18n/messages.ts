import { defineMessages } from '@/shared/i18n'

// FRD-12 : textes de l'ADR 0056 (point 5), absents de la maquette et à y ajouter.
export const blockUserMessages = defineMessages({
  fr: {
    title: 'Bloquer @{username} ?',
    text: 'Votre amitié et vos invitations en attente sont effacées, et vous ne pourrez plus vous écrire en direct. Les groupes communs ne changent pas.',
    submit: 'Bloquer',
    blockedTitle: 'Utilisateurs bloqués',
    blockedText: 'Ils ne peuvent plus vous inviter ni vous écrire en direct.',
    none: 'Aucun utilisateur bloqué.',
    unblock: 'Débloquer',
    unblockNamed: 'Débloquer @{username}',
  },
  en: {
    title: 'Block @{username}?',
    text: 'Your friendship and pending invitations are deleted, and you will no longer be able to write to each other directly. Shared groups do not change.',
    submit: 'Block',
    blockedTitle: 'Blocked users',
    blockedText: 'They can no longer invite you or write to you directly.',
    none: 'No blocked users.',
    unblock: 'Unblock',
    unblockNamed: 'Unblock @{username}',
  },
})

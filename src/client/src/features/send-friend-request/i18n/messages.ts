import { defineMessages } from '@/shared/i18n'

// Amis-Ordinateur et Amis-Telephone (formulaire, aide, « déjà invité », identifiant inexistant), Etats (invitation
// envoyée) ; autres refus : tableau de 10.1 du CDC (ADR 0038, point 1).
export const sendFriendRequestMessages = defineMessages({
  fr: {
    title: 'Ajouter un ami',
    close: 'Fermer',
    username: 'Identifiant',
    submit: 'Envoyer l’invitation',
    help: 'Saisissez l’identifiant exact : SEAL ne propose pas d’annuaire d’utilisateurs.',
    // Texte d'AUTH-01 de l'inscription (entities/account), recopié par tranche (ADR 0017).
    invalidUsername: '3 à 20 caractères : minuscules, chiffres, et « . » ou « _ » entre deux.',
    sent: 'Invitation envoyée à {username}.',
    notFound: 'Aucun utilisateur ne porte l’identifiant {username}.',
    incoming: '{username} vous a déjà invité. Acceptez directement !',
    accept: 'Accepter l’invitation',
    // ADR 0038 (point 2) : invitation close entre-temps.
    gone: 'Cette invitation n’existe plus.',
    self: 'Vous ne pouvez pas vous inviter vous-même',
    alreadyFriends: 'Vous êtes déjà amis',
    alreadyPending: 'Invitation déjà envoyée',
    cannotInvite: 'Impossible d’inviter cet utilisateur',
  },
  en: {
    title: 'Add a friend',
    close: 'Close',
    username: 'Username',
    submit: 'Send the invitation',
    help: 'Enter the exact username: SEAL offers no user directory.',
    invalidUsername:
      '3 to 20 characters: lowercase letters, digits, and “.” or “_” between two of them.',
    sent: 'Invitation sent to {username}.',
    notFound: 'No user has the username {username}.',
    incoming: '{username} has already invited you. Accept directly!',
    accept: 'Accept the invitation',
    gone: 'This invitation no longer exists.',
    self: 'You cannot invite yourself',
    alreadyFriends: 'You are already friends',
    alreadyPending: 'Invitation already sent',
    cannotInvite: 'Unable to invite this user',
  },
})

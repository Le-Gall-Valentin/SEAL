import { defineMessages } from '@/shared/i18n'

// Dialogue-Suppression ; carte de la section Zone dangereuse : ADR 0055 (décision 6).
export const deleteAccountMessages = defineMessages({
  fr: {
    cardTitle: 'Supprimer le compte',
    open: 'Supprimer le compte…',
    title: 'Supprimer définitivement votre compte ?',
    irreversible: 'Cette action est irréversible.',
    warning:
      'Vos amis, vos invitations et vos clés seront effacés et votre certificat révoqué. Les messages déjà envoyés restent chiffrés chez vos contacts, attribués à « Compte supprimé ». Votre identifiant ne pourra jamais être réutilisé.',
    confirmLabel: 'Pour confirmer, saisissez votre identifiant :',
    confirmed: 'Identifiant confirmé',
    password: 'Mot de passe',
    invalidPassword: 'Mot de passe incorrect.',
    submit: 'Supprimer définitivement',
    // KEY-42, ADR 0054 (décision 19).
    waiting: 'Fermez vos autres onglets SEAL pour terminer l’effacement.',
  },
  en: {
    cardTitle: 'Delete the account',
    open: 'Delete the account…',
    title: 'Permanently delete your account?',
    irreversible: 'This cannot be undone.',
    warning:
      'Your friends, your invitations and your keys will be erased and your certificate revoked. Messages already sent stay encrypted with your contacts, attributed to “Deleted account”. Your username can never be reused.',
    confirmLabel: 'To confirm, enter your username:',
    confirmed: 'Username confirmed',
    password: 'Password',
    invalidPassword: 'Incorrect password.',
    submit: 'Delete permanently',
    waiting: 'Close your other SEAL tabs to finish erasing.',
  },
})

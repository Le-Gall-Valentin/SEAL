import { defineMessages } from '@/shared/i18n'

// Mot-de-passe-oublie et Nouveau-Mot-de-passe, sans les clés, la double authentification ni OAuth (ADR 0024, points 3
// et 9) ; états absents de la maquette : ADR 0024, point 9.
export const passwordResetMessages = defineMessages({
  fr: {
    email: 'Courriel',
    invalidEmail: 'Adresse invalide.',
    send: 'Envoyer le lien',
    sentTitle: 'Vérifiez votre boîte de réception',
    sentBody:
      'Si un compte correspond à cette adresse, un lien vient de partir. Il est valable 30 minutes et ne sert qu’une fois.',
    sessionsInfo: 'Après la réinitialisation, toutes vos sessions seront fermées.',
    title: 'Nouveau mot de passe',
    forAccount: 'Pour',
    expiresInOne: 'Ce lien expire dans 1 minute.',
    expiresInMany: 'Ce lien expire dans {count} minutes.',
    period: '.',
    newPassword: 'Nouveau mot de passe',
    sessionsNote: 'Toutes vos sessions seront fermées. Reconnectez-vous ensuite.',
    submit: 'Enregistrer le mot de passe',
    deadLink: 'Ce lien n’est plus valable.',
    requestNew: 'Demander un nouveau lien',
    retry: 'Réessayer',
  },
  en: {
    email: 'Email',
    invalidEmail: 'Invalid address.',
    send: 'Send the link',
    sentTitle: 'Check your inbox',
    sentBody:
      'If an account matches this address, a link has just been sent. It is valid for 30 minutes and works only once.',
    sessionsInfo: 'After the reset, all your sessions will be closed.',
    title: 'New password',
    forAccount: 'For',
    expiresInOne: 'This link expires in 1 minute.',
    expiresInMany: 'This link expires in {count} minutes.',
    period: '.',
    newPassword: 'New password',
    sessionsNote: 'All your sessions will be closed. Sign in again afterwards.',
    submit: 'Save the password',
    deadLink: 'This link is no longer valid.',
    requestNew: 'Request a new link',
    retry: 'Try again',
  },
})

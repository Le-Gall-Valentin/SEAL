import { defineMessages } from '@/shared/i18n'

// Dialogues-Compte : dialogue de ré-authentification, textes validés par Valentin (ADR 0035, point 1).
export const reauthMessages = defineMessages({
  fr: {
    title: 'Confirmez votre identité',
    subtitle: 'Cette action est protégée.',
    passwordIntro: 'Saisissez votre mot de passe pour continuer. La confirmation vaut 10 minutes.',
    providerIntro: 'Reconnectez-vous avec le fournisseur lié à votre compte pour continuer.',
    password: 'Mot de passe',
    submit: 'Confirmer',
    invalidPassword: 'Mot de passe incorrect.',
    // AUTH-55, ADR 0055 (décision 14) : Dialogues-Compte, confirmation par le code.
    useTotp: 'Utiliser l’application d’authentification',
    usePassword: 'Utiliser le mot de passe',
    totpIntro:
      'Saisissez le code à 6 chiffres de votre application d’authentification pour continuer. La confirmation vaut 10 minutes.',
    code: 'Code de l’application',
    invalidCode: 'Code incorrect.',
    rejected: 'La confirmation par le fournisseur a échoué. Réessayez.',
    rateLimitedTitle: 'Trop de tentatives',
    rateLimitedBody: 'Réessayez plus tard.',
    // ACC-04, ADR 0055 (décision 6) : Etats-Compte.
    alreadyLinked: 'Ce compte est déjà lié à un autre compte SEAL.',
    // ACC-05, ADR 0056 (décision 17) : la même confirmation, au verrou de l'écran.
    lockSubtitle: 'SEAL est verrouillé.',
    lockPasswordIntro: 'Saisissez votre mot de passe pour reprendre.',
    lockTotpIntro:
      'Saisissez le code à 6 chiffres de votre application d’authentification pour reprendre.',
    lockProviderIntro: 'Reconnectez-vous avec le fournisseur lié à votre compte pour reprendre.',
  },
  en: {
    title: 'Confirm your identity',
    subtitle: 'This action is protected.',
    passwordIntro: 'Enter your password to continue. The confirmation lasts 10 minutes.',
    providerIntro: 'Sign in again with the provider linked to your account to continue.',
    password: 'Password',
    submit: 'Confirm',
    invalidPassword: 'Incorrect password.',
    useTotp: 'Use the authenticator app',
    usePassword: 'Use the password',
    totpIntro:
      'Enter the 6-digit code from your authenticator app to continue. The confirmation lasts 10 minutes.',
    code: 'App code',
    invalidCode: 'Incorrect code.',
    rejected: 'Confirmation with the provider failed. Try again.',
    rateLimitedTitle: 'Too many attempts',
    rateLimitedBody: 'Try again later.',
    alreadyLinked: 'This account is already linked to another SEAL account.',
    lockSubtitle: 'SEAL is locked.',
    lockPasswordIntro: 'Enter your password to resume.',
    lockTotpIntro: 'Enter the 6-digit code from your authenticator app to resume.',
    lockProviderIntro: 'Sign in again with the provider linked to your account to resume.',
  },
})

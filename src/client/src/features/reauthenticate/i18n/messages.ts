import { defineMessages } from '@/shared/i18n'

// Dialogue de ré-authentification, absent de la maquette : textes validés par Valentin (ADR 0035, point 1).
export const reauthMessages = defineMessages({
  fr: {
    title: 'Confirmez votre identité',
    subtitle: 'Cette action est protégée.',
    passwordIntro: 'Saisissez votre mot de passe pour continuer. La confirmation vaut 10 minutes.',
    providerIntro: 'Reconnectez-vous avec le fournisseur lié à votre compte pour continuer.',
    password: 'Mot de passe',
    submit: 'Confirmer',
    invalidPassword: 'Mot de passe incorrect.',
    // AUTH-55, ADR 0055 (décision 14) : textes à ajouter à la maquette.
    useTotp: 'Utiliser l’application d’authentification',
    usePassword: 'Utiliser le mot de passe',
    totpIntro:
      'Saisissez le code à 6 chiffres de votre application d’authentification pour continuer. La confirmation vaut 10 minutes.',
    code: 'Code de l’application',
    invalidCode: 'Code incorrect.',
    rejected: 'La confirmation par le fournisseur a échoué. Réessayez.',
    rateLimitedTitle: 'Trop de tentatives',
    rateLimitedBody: 'Réessayez plus tard.',
    // ACC-04, ADR 0055 (décision 6) : texte à ajouter à la maquette.
    alreadyLinked: 'Ce compte est déjà lié à un autre compte SEAL.',
  },
})

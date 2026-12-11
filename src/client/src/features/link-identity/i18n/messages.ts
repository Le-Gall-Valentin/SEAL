import { defineMessages } from '@/shared/i18n'

// Parametres-Ordinateur, carte « Comptes liés » ; refus : Etats-Compte (ADR 0055, décision 6).
export const linkIdentityMessages = defineMessages({
  fr: {
    link: 'Lier',
    unlink: 'Délier',
    lastMethod:
      'Définissez d’abord un mot de passe : ce fournisseur est votre seule méthode de connexion.',
  },
  en: {
    link: 'Link',
    unlink: 'Unlink',
    lastMethod: 'Set a password first: this provider is your only sign-in method.',
  },
})

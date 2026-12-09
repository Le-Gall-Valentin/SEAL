import { defineMessages } from '@/shared/i18n'

// Parametres-Ordinateur, carte « Comptes liés » ; refus : ADR 0055 (décision 6), textes à ajouter à la maquette.
export const linkIdentityMessages = defineMessages({
  fr: {
    link: 'Lier',
    unlink: 'Délier',
    alreadyLinked: 'Ce compte est déjà lié à un autre compte SEAL.',
    lastMethod:
      'Définissez d’abord un mot de passe : ce fournisseur est votre seule méthode de connexion.',
  },
})

import { defineMessages } from '@/shared/i18n'

// Inscription-Telephone et Nouveau-Mot-de-passe ; niveaux de l'ADR 0007 (point 6). Phrase sur les mots de passe
// divulgués masquée jusqu'à AUTH-12 (ADR 0007, point 9) ; état des règles pour les lecteurs d'écran et confirmation
// différente : ADR 0024, points 9 et 10.
export const passwordMessages = defineMessages({
  fr: {
    length: '15 caractères ou plus',
    context: 'Ni votre identifiant, ni votre courriel, ni « seal »',
    blocklist: 'Absent des mots de passe les plus courants',
    composition: 'Aucune règle de composition : une phrase de passe suffit.',
    met: 'respectée',
    unmet: 'non respectée',
    confirm: 'Confirmer le mot de passe',
    mismatch: 'Les mots de passe ne correspondent pas.',
    // AUTH-12, ADR 0055 (décision 6) : Etats-Compte.
    compromised: 'Ce mot de passe a déjà été divulgué. Choisissez-en un autre.',
    strength: 'Robustesse',
    level0: 'Insuffisant',
    level1: 'Passable',
    level2: 'Correct',
    level3: 'Bon',
    level4: 'Excellent',
  },
  en: {
    length: '15 characters or more',
    context: 'Neither your username, nor your email, nor “seal”',
    blocklist: 'Not among the most common passwords',
    composition: 'No composition rules: a passphrase is enough.',
    met: 'met',
    unmet: 'not met',
    confirm: 'Confirm password',
    mismatch: 'The passwords do not match.',
    compromised: 'This password has already been leaked. Choose another one.',
    strength: 'Strength',
    level0: 'Too weak',
    level1: 'Fair',
    level2: 'Decent',
    level3: 'Good',
    level4: 'Excellent',
  },
})

import { defineMessages } from '@/shared/i18n'

// Parametres-Ordinateur, Parametres-Tablette, Parametres-Telephone et Parametres-Telephone-Preferences (ADR 0035,
// ADR 0054).
export const settingsMessages = defineMessages({
  fr: {
    title: 'Paramètres',
    sections: 'Sections des paramètres',
    account: 'Compte',
    accountSummary: 'Profil, courriel, mot de passe, comptes liés',
    // ACC-04 : carte « Comptes liés » de Parametres-Ordinateur.
    linkedTitle: 'Comptes liés',
    linkedDescription:
      'Connectez-vous avec un fournisseur d’identité en plus de votre mot de passe.',
    linked: 'Lié',
    notLinked: 'Non lié',
    uqacAccount: '(compte UQAC)',
    usernameFinal: 'Identifiant définitif',
    // ADR 0054 (décision 5), Parametres-Tablette et Parametres-Telephone : section Sécurité, carte « Mes clés ».
    security: 'Sécurité',
    // ACC-07 : Parametres-Ordinateur, Parametres-Telephone.
    danger: 'Zone dangereuse',
    dangerSummary: 'Suppression du compte',
    securitySummary: 'Sessions, double authentification, clés',
    // Parametres-Tablette, carte « Sessions actives » ; appareil non reconnu : ADR 0055, texte à ajouter à la maquette.
    sessionsTitle: 'Sessions actives',
    sessionsText:
      'Sessions ouvertes sur votre compte. Elles expirent après 30 minutes d’inactivité ou 12 heures au total ; les adresses IP sont tronquées.',
    thisSession: 'Cette session',
    activeNow: 'Active maintenant',
    lastActivity: 'Dernière activité il y a {minutes} min',
    unknownDevice: 'Appareil inconnu',
    // Parametres-Tablette ; état désactivé : ADR 0055 (décision 6), texte à ajouter à la maquette.
    totpTitle: 'Double authentification (TOTP)',
    totpOn: 'Activée — un code vous est demandé à chaque connexion.',
    totpOff: 'Désactivée — seul votre mot de passe ou votre fournisseur vous est demandé.',
    totpEnable: 'Activer',
    totpDisable: 'Désactiver',
    totpEnabled: 'Double authentification activée.',
    // AUTH-43, ADR 0055 (décision 14) : nombre de codes restants, accordé.
    totpCodesMany: '{count} codes de secours',
    totpCodesOne: '1 code de secours',
    totpCodesNone: 'Aucun code de secours',
    keysTitle: 'Mes clés',
    keysText:
      'Votre clé d’identité publique. Un contact la compare, écran contre écran, avec l’empreinte qu’il voit pour vous.',
    copyFingerprint: 'Copier l’empreinte',
    identityKey: 'Clé d’identité · créée le {date}',
    identityBlocks: 'Empreinte de la clé, en blocs de quatre caractères',
    recoveryKey: 'Clé de récupération',
    recoveryText: 'Restaure vos clés sur un nouvel appareil',
    recoveryTextDated: 'Restaure vos clés sur un nouvel appareil · créée le {date}',
    regenerate: 'Régénérer…',
    authority: 'Autorité SEAL',
    authorityText: 'Empreinte de la clé qui certifie les comptes de ce serveur',
    authorityBlocks: 'Empreinte de l’Autorité, en blocs de quatre caractères',
    back: 'Paramètres',
  },
})

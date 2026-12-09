import { defineMessages } from '@/shared/i18n'

// Parametres-Ordinateur, Parametres-Tablette, Parametres-Telephone et Parametres-Telephone-Preferences (ADR 0035,
// ADR 0054).
export const settingsMessages = defineMessages({
  fr: {
    title: 'Paramètres',
    sections: 'Sections des paramètres',
    account: 'Compte',
    // ADR 0035 : « comptes liés » revient avec ACC-04 (P1) ; SEAL n'annonce pas une fonction absente.
    accountSummary: 'Profil, courriel, mot de passe',
    usernameFinal: 'Identifiant définitif',
    // ADR 0054 (décision 5), Parametres-Tablette et Parametres-Telephone : section Sécurité, carte « Mes clés ».
    security: 'Sécurité',
    // Comme « comptes liés » (ADR 0035) : sessions et double authentification arrivent avec la PR 4 du lot 5.
    securitySummary: 'Clés',
    // Parametres-Tablette ; état désactivé : ADR 0055 (décision 6), texte à ajouter à la maquette.
    totpTitle: 'Double authentification (TOTP)',
    totpOn: 'Activée — un code vous est demandé à chaque connexion.',
    totpOff: 'Désactivée — seul votre mot de passe ou votre fournisseur vous est demandé.',
    totpEnable: 'Activer',
    totpDisable: 'Désactiver',
    totpEnabled: 'Double authentification activée.',
    totpCodes: '10 codes de secours',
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

import { defineMessages } from '@/shared/i18n'

// Maquettes Securite-Ordinateur et Conv-Telephone-Fil (KEY-51, KEY-52, ADR 0054 décision 6).
export const conversationSecurityMessages = defineMessages({
  fr: {
    title: 'Sécurité de la conversation',
    closePanel: 'Fermer le panneau',
    close: 'Fermer',
    encryption: 'Chaque message est chiffré pour {name} et pour vous, puis signé par son auteur.',
    changedTitle: 'La clé de {name} a changé',
    changedText:
      '{name} a réinitialisé son identité SEAL ; un nouvel appareil, lui, garde la même clé. Ses messages portent un sceau ambre tant que vous n’avez pas vérifié ou accepté cette clé.',
    theirKey: 'Clé de {name}',
    yourKey: 'Votre clé',
    copy: 'Copier l’empreinte',
    // KEY-53, ADR 0059 : maquette Securite-Ordinateur.
    showQr: 'Afficher le QR de votre clé',
    compare:
      'Comparez ces empreintes en personne avec {name}, écran contre écran, ou scannez son QR. Si le motif et les blocs correspondent, marquez la clé comme vérifiée.',
    // Constat 18 de l'audit fonctionnel (ADR 0062, décision 3) : la clé déjà vérifiée, la première phrase seule.
    compareVerified:
      'Comparez ces empreintes en personne avec {name}, écran contre écran, ou scannez son QR.',
    markVerified: 'Marquer comme vérifiée',
    acceptUnverified: 'Accepter sans vérifier',
  },
  en: {
    title: 'Conversation security',
    closePanel: 'Close panel',
    close: 'Close',
    encryption: 'Each message is encrypted for {name} and for you, then signed by its author.',
    changedTitle: '{name}’s key has changed',
    changedText:
      '{name} reset their SEAL identity; a new device keeps the same key. Their messages carry an amber seal until you verify or accept this key.',
    theirKey: '{name}’s key',
    yourKey: 'Your key',
    copy: 'Copy fingerprint',
    showQr: 'Show your key QR',
    compare:
      'Compare these fingerprints in person with {name}, screen to screen, or scan their QR. If the pattern and the blocks match, mark the key as verified.',
    compareVerified:
      'Compare these fingerprints in person with {name}, screen to screen, or scan their QR.',
    markVerified: 'Mark as verified',
    acceptUnverified: 'Accept without verifying',
  },
})

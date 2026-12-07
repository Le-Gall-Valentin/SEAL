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
    compare:
      'Comparez ces empreintes en personne avec {name}, écran contre écran. Si le motif et les blocs correspondent, marquez la clé comme vérifiée.',
    markVerified: 'Marquer comme vérifiée',
    acceptUnverified: 'Accepter sans vérifier',
  },
})

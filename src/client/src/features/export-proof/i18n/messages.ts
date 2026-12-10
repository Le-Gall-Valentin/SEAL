import { defineMessages } from '@/shared/i18n'

// Carte « Message scellé » de la maquette Signes (version 47) : bouton (ADR 0049, décision 14) et échec annoncé
// (décision 20).
export const exportProofMessages = defineMessages({
  fr: {
    exportProof: 'Exporter une preuve',
    exportFailed: 'Impossible d’exporter la preuve. Réessayez.',
  },
  en: {
    exportProof: 'Export a proof',
    exportFailed: 'Unable to export the proof. Try again.',
  },
})

import { defineMessages } from '@/shared/i18n'

// KEY-15 : textes de l'écran Confiance-Cles, section « Journal de transparence » (ADR 0059, décision 7).
export const certificateUnloggedPageMessages = defineMessages({
  fr: {
    title: 'Certificat hors du journal de transparence',
    text: 'Le journal public des certificats SEAL ne contient pas le vôtre, ou il a été réécrit : le serveur a peut-être émis une autre clé à votre nom. Par sécurité, SEAL est bloqué : prévenez l’administrateur du serveur.',
  },
  en: {
    title: 'Certificate missing from the transparency log',
    text: 'The public log of SEAL certificates does not contain yours, or it was rewritten: the server may have issued another key in your name. For your safety, SEAL is blocked: notify the server administrator.',
  },
})

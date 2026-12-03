import { defineMessages } from '@/shared/i18n'

// Maquettes Etats-Securite et Conv-Telephone-Fil (CDC 7.7) ; textes absents de la maquette : ADR 0048, décision 2.
// Sans prénom connu (ancien membre), l'explication se dit sans lui.
export const messageMessages = defineMessages({
  fr: {
    signatureInvalidTitle: 'Signature invalide — contenu masqué',
    // Maquette Signes : carte « Message scellé » d'un message vérifié (NR-03).
    sealTitle: 'Message scellé',
    sealEncrypted: 'Chiffré de bout en bout',
    sealSignature: 'Signature vérifiée',
    sealAuthor: 'Auteur authentifié ·',
    // Maquette Conv-Ordinateur : accusés de son message (NR-04).
    receiptDelivered: 'Distribué',
    receiptRead: 'Lu',
    signatureInvalidBefore: 'Ce message ne provient peut-être pas de ',
    signatureInvalidAfter: '. Il ne sera pas affiché.',
    signatureInvalidUnknown:
      'Ce message ne provient peut-être pas de l’expéditeur annoncé. Il ne sera pas affiché.',
    integrityTitle: 'Message altéré — contenu masqué',
    integrityText: 'Son contenu ne correspond plus à ce qui a été chiffré. Il ne sera pas affiché.',
    hiddenAt: 'Masqué · {time}',
    undecryptable: 'Message illisible sur cet appareil',
    gapTitle: 'Un message manque',
    gapText: 'Un message de {name} n’est jamais arrivé entre {from} et {to}.',
    gapTextAnonymous: 'Un message n’est jamais arrivé entre {from} et {to}.',
    replayedTitle: 'Message rejoué',
    replayedText: 'Ce message de {name} a déjà été reçu une fois.',
    replayedTextAnonymous: 'Ce message a déjà été reçu une fois.',
    clockSkewTitle: 'Heure douteuse',
    clockSkewText: 'Ce message de {name} est daté de plus de 5 minutes d’écart avec son arrivée.',
    clockSkewTextAnonymous: 'Ce message est daté de plus de 5 minutes d’écart avec son arrivée.',
    recipientsTitle: 'Destinataires inattendus',
    recipientsText:
      'Ce message de {name} n’était pas adressé exactement aux membres de la conversation.',
    recipientsTextAnonymous:
      'Ce message n’était pas adressé exactement aux membres de la conversation.',
  },
})

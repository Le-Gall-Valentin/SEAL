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
  en: {
    signatureInvalidTitle: 'Invalid signature — content hidden',
    sealTitle: 'Sealed message',
    sealEncrypted: 'End-to-end encrypted',
    sealSignature: 'Signature verified',
    sealAuthor: 'Authenticated author ·',
    receiptDelivered: 'Delivered',
    receiptRead: 'Read',
    signatureInvalidBefore: 'This message may not come from ',
    signatureInvalidAfter: '. It will not be shown.',
    signatureInvalidUnknown:
      'This message may not come from the stated sender. It will not be shown.',
    integrityTitle: 'Altered message — content hidden',
    integrityText: 'Its content no longer matches what was encrypted. It will not be shown.',
    hiddenAt: 'Hidden · {time}',
    undecryptable: 'Message unreadable on this device',
    gapTitle: 'A message is missing',
    gapText: 'A message from {name} never arrived between {from} and {to}.',
    gapTextAnonymous: 'A message never arrived between {from} and {to}.',
    replayedTitle: 'Replayed message',
    replayedText: 'This message from {name} was already received once.',
    replayedTextAnonymous: 'This message was already received once.',
    clockSkewTitle: 'Doubtful time',
    clockSkewText: 'This message from {name} is dated more than 5 minutes away from its arrival.',
    clockSkewTextAnonymous: 'This message is dated more than 5 minutes away from its arrival.',
    recipientsTitle: 'Unexpected recipients',
    recipientsText:
      'This message from {name} was not addressed exactly to the conversation’s members.',
    recipientsTextAnonymous:
      'This message was not addressed exactly to the conversation’s members.',
  },
})

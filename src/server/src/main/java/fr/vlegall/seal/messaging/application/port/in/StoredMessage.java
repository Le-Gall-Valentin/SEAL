package fr.vlegall.seal.messaging.application.port.in;

import java.time.Instant;
import java.util.UUID;

/** MSG-27, CNV-05 : un message stocké, tel que l'historique et {@code msg.new} le rendent (ADR 0046). */
public interface StoredMessage {

    UUID messageId();

    UUID conversationId();

    long serverSeq();

    /** À la milliseconde. */
    Instant serverReceivedAt();

    /** L'enveloppe, en JSON. */
    String envelopeJson();

    /** NR-03 : émetteur annoncé par l'enveloppe, repris par le jeton. */
    UUID senderId();

    /** NR-03 : empreinte de l'enveloppe visible (PROTOCOL.md 6.7), reprise par le jeton. */
    byte[] envelopeHash();

    /** NR-03 : signature du jeton par l'Autorité ; ses champs sont ceux de ce message (PROTOCOL.md, section 8). */
    byte[] timestampSignature();
}

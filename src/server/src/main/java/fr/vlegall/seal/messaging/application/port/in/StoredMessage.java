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
}

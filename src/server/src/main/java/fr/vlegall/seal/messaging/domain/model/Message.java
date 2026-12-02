package fr.vlegall.seal.messaging.domain.model;

import java.time.Instant;
import java.util.Objects;
import java.util.UUID;

/**
 * MSG-27, CDC 13 : un message accepté, tel que la table {@code messages} le garde : son enveloppe opaque, son
 * empreinte (ADR 0046, point 2), son jeton d'horodatage (NR-03), le {@code senderSeq} déclaré (ADR 0043, point 6) et l'heure de réception du serveur.
 */
public record Message(
        UUID messageId,
        UUID conversationId,
        long serverSeq,
        UUID senderId,
        long senderSeq,
        byte[] senderCertSerial,
        String envelopeJson,
        byte[] envelopeHash,
        Instant serverReceivedAt,
        MessageTimestamp timestamp) {

    public Message {
        Objects.requireNonNull(messageId, "messageId");
        Objects.requireNonNull(conversationId, "conversationId");
        Objects.requireNonNull(senderId, "senderId");
        Objects.requireNonNull(envelopeJson, "envelopeJson");
        Objects.requireNonNull(serverReceivedAt, "serverReceivedAt");
        Objects.requireNonNull(timestamp, "timestamp"); // NR-03 : aucun message sans jeton (ADR 0049, décision 5)
        if (serverSeq < 1 || senderSeq < 1) {
            throw new IllegalArgumentException("serverSeq et senderSeq commencent à 1");
        }
        senderCertSerial =
                Objects.requireNonNull(senderCertSerial, "senderCertSerial").clone();
        envelopeHash = Objects.requireNonNull(envelopeHash, "envelopeHash").clone();
    }

    @Override
    public byte[] senderCertSerial() {
        return senderCertSerial.clone();
    }

    @Override
    public byte[] envelopeHash() {
        return envelopeHash.clone();
    }

    /** SEC-21 : les identifiants, jamais l'enveloppe ni ses octets. */
    @Override
    public String toString() {
        return "Message[messageId=" + messageId + ", conversationId=" + conversationId + ", serverSeq=" + serverSeq
                + ", senderId=" + senderId + ", senderSeq=" + senderSeq + "]";
    }
}

package fr.vlegall.seal.pki.domain.model;

import fr.vlegall.seal.crypto.Canonical;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Arrays;
import java.util.Objects;
import java.util.UUID;

/**
 * NR-03 : jeton d'horodatage d'un message accepté, signé par l'Autorité (CDC 9, PROTOCOL.md section 8, ADR 0049). Il
 * atteste que l'enveloppe d'empreinte {@code envelopeHash} existait à {@code serverReceivedAt}, au rang {@code
 * serverSeq} de sa conversation.
 *
 * <pre>
 * TimestampToken = struct("SEAL-tsa-v1", uuid(messageId), uuid(conversationId), uuid(senderId), bytes(envelopeHash),
 *     u64(serverReceivedAt), u64(serverSeq))
 * </pre>
 */
public record TimestampToken(
        UUID messageId,
        UUID conversationId,
        UUID senderId,
        byte[] envelopeHash,
        Instant serverReceivedAt,
        long serverSeq) {

    public static final String LABEL = "SEAL-tsa-v1";

    /** SHA-256 de l'enveloppe visible (PROTOCOL.md, section 6.7). */
    public static final int ENVELOPE_HASH_BYTES = 32;

    public TimestampToken {
        Objects.requireNonNull(messageId, "messageId");
        Objects.requireNonNull(conversationId, "conversationId");
        Objects.requireNonNull(senderId, "senderId");
        if (Objects.requireNonNull(envelopeHash, "envelopeHash").length != ENVELOPE_HASH_BYTES) {
            throw new IllegalArgumentException("envelopeHash fait 32 octets");
        }
        envelopeHash = envelopeHash.clone();
        Objects.requireNonNull(serverReceivedAt, "serverReceivedAt");
        if (!serverReceivedAt.equals(serverReceivedAt.truncatedTo(ChronoUnit.MILLIS))) {
            throw new IllegalArgumentException("serverReceivedAt est à la milliseconde");
        }
        if (serverSeq < 1) {
            throw new IllegalArgumentException("serverSeq commence à 1");
        }
    }

    /** Octets signés par l'Autorité. */
    public byte[] encode() {
        return Canonical.struct(
                LABEL,
                Canonical.uuid(messageId),
                Canonical.uuid(conversationId),
                Canonical.uuid(senderId),
                Canonical.bytes(envelopeHash),
                Canonical.u64(serverReceivedAt.toEpochMilli()),
                Canonical.u64(serverSeq));
    }

    @Override
    public byte[] envelopeHash() {
        return envelopeHash.clone();
    }

    @Override
    public boolean equals(Object other) {
        return other instanceof TimestampToken that && Arrays.equals(encode(), that.encode());
    }

    @Override
    public int hashCode() {
        return Arrays.hashCode(encode());
    }

    @Override
    public String toString() {
        return "TimestampToken[messageId=" + messageId + ", serverSeq=" + serverSeq + "]";
    }
}

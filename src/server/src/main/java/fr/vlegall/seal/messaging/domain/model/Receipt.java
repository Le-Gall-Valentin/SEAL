package fr.vlegall.seal.messaging.domain.model;

import fr.vlegall.seal.crypto.Canonical;
import java.time.Instant;
import java.util.Arrays;
import java.util.Objects;
import java.util.UUID;

/**
 * NR-04 : accusé signé par l'IK du destinataire (CDC 9, PROTOCOL.md section 10, ADR 0049). {@code payloadHash} vaut
 * SHA-256 du {@code SignedPayload} déchiffré : le serveur ne peut pas le contrôler, l'émetteur si.
 *
 * <pre>
 * Receipt = struct("SEAL-receipt-v1", u8(kind), uuid(messageId), uuid(conversationId), uuid(recipientId),
 *     bytes(recipientCertSerial), bytes(SHA-256(SignedPayload)), u64(at))
 * </pre>
 */
public record Receipt(
        ReceiptKind kind,
        UUID messageId,
        UUID conversationId,
        UUID recipientId,
        byte[] recipientCertSerial,
        byte[] payloadHash,
        Instant at) {

    public static final String LABEL = "SEAL-receipt-v1";

    private static final int SERIAL_BYTES = 16;
    private static final int HASH_BYTES = 32;

    public Receipt {
        Objects.requireNonNull(kind, "kind");
        Objects.requireNonNull(messageId, "messageId");
        Objects.requireNonNull(conversationId, "conversationId");
        Objects.requireNonNull(recipientId, "recipientId");
        if (Objects.requireNonNull(recipientCertSerial, "recipientCertSerial").length != SERIAL_BYTES) {
            throw new IllegalArgumentException("un numéro de série fait 16 octets");
        }
        if (Objects.requireNonNull(payloadHash, "payloadHash").length != HASH_BYTES) {
            throw new IllegalArgumentException("payloadHash fait 32 octets");
        }
        recipientCertSerial = recipientCertSerial.clone();
        payloadHash = payloadHash.clone();
        Objects.requireNonNull(at, "at");
    }

    /** Octets signés par le destinataire. */
    public byte[] encode() {
        return Canonical.struct(
                LABEL,
                Canonical.u8(kind.code()),
                Canonical.uuid(messageId),
                Canonical.uuid(conversationId),
                Canonical.uuid(recipientId),
                Canonical.bytes(recipientCertSerial),
                Canonical.bytes(payloadHash),
                Canonical.u64(at.toEpochMilli()));
    }

    @Override
    public byte[] recipientCertSerial() {
        return recipientCertSerial.clone();
    }

    @Override
    public byte[] payloadHash() {
        return payloadHash.clone();
    }

    @Override
    public boolean equals(Object other) {
        return other instanceof Receipt that && Arrays.equals(encode(), that.encode());
    }

    @Override
    public int hashCode() {
        return Arrays.hashCode(encode());
    }

    @Override
    public String toString() {
        return "Receipt[kind=" + kind + ", messageId=" + messageId + ", recipientId=" + recipientId + "]";
    }
}

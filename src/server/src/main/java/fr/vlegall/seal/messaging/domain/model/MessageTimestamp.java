package fr.vlegall.seal.messaging.domain.model;

import java.util.Objects;

/**
 * NR-03 : jeton d'horodatage d'un message, tel que l'Autorité l'a signé (octets canoniques et signature, PROTOCOL.md
 * section 8), gardé dans les colonnes {@code timestamp_token} et {@code timestamp_signature} (ADR 0049, décision 6).
 */
public record MessageTimestamp(byte[] token, byte[] signature) {

    public MessageTimestamp {
        token = Objects.requireNonNull(token, "token").clone();
        signature = Objects.requireNonNull(signature, "signature").clone();
    }

    @Override
    public byte[] token() {
        return token.clone();
    }

    @Override
    public byte[] signature() {
        return signature.clone();
    }

    @Override
    public boolean equals(Object other) {
        return other instanceof MessageTimestamp that
                && java.util.Arrays.equals(token, that.token)
                && java.util.Arrays.equals(signature, that.signature);
    }

    @Override
    public int hashCode() {
        return 31 * java.util.Arrays.hashCode(token) + java.util.Arrays.hashCode(signature);
    }

    @Override
    public String toString() {
        return "MessageTimestamp";
    }
}

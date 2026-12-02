package fr.vlegall.seal.conversations.domain.model;

import java.util.Arrays;
import java.util.Objects;
import java.util.UUID;

/**
 * NR-03 : ce que le jeton d'horodatage ajoute au message posté (émetteur annoncé, empreinte de l'enveloppe et signature
 * de l'Autorité) ; ses autres champs sont ceux du message (PROTOCOL.md, section 8 ; ADR 0049).
 */
public record MessageStamp(UUID senderId, byte[] envelopeHash, byte[] signature) {

    public MessageStamp {
        Objects.requireNonNull(senderId, "senderId");
        envelopeHash = Objects.requireNonNull(envelopeHash, "envelopeHash").clone();
        signature = Objects.requireNonNull(signature, "signature").clone();
    }

    @Override
    public byte[] envelopeHash() {
        return envelopeHash.clone();
    }

    @Override
    public byte[] signature() {
        return signature.clone();
    }

    @Override
    public boolean equals(Object other) {
        return other instanceof MessageStamp that
                && senderId.equals(that.senderId)
                && Arrays.equals(envelopeHash, that.envelopeHash)
                && Arrays.equals(signature, that.signature);
    }

    @Override
    public int hashCode() {
        return Objects.hash(senderId, Arrays.hashCode(envelopeHash), Arrays.hashCode(signature));
    }

    @Override
    public String toString() {
        return "MessageStamp[senderId=" + senderId + "]";
    }
}

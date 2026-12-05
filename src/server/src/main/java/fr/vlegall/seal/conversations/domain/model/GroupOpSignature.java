package fr.vlegall.seal.conversations.domain.model;

import java.time.Instant;
import java.util.Arrays;
import java.util.Objects;

/**
 * GRP-10, ADR 0051 (décision 2) : ce que le client joint à une action de groupe, {@code op: {seq, prevHash,
 * actorCertSerial, at, signature}}. Le reste de l'opération (type, conversation, acteur, cibles, nom) se déduit de la
 * route et de la session ; la signature ne se vérifie donc que si le client a signé exactement cette action.
 */
public record GroupOpSignature(long seq, byte[] prevHash, byte[] actorCertSerial, Instant at, byte[] signature) {

    public GroupOpSignature {
        prevHash = Objects.requireNonNull(prevHash, "prevHash").clone();
        actorCertSerial =
                Objects.requireNonNull(actorCertSerial, "actorCertSerial").clone();
        Objects.requireNonNull(at, "at");
        signature = Objects.requireNonNull(signature, "signature").clone();
    }

    @Override
    public byte[] prevHash() {
        return prevHash.clone();
    }

    @Override
    public byte[] actorCertSerial() {
        return actorCertSerial.clone();
    }

    @Override
    public byte[] signature() {
        return signature.clone();
    }

    @Override
    public boolean equals(Object other) {
        return other instanceof GroupOpSignature that
                && seq == that.seq
                && Arrays.equals(prevHash, that.prevHash)
                && Arrays.equals(actorCertSerial, that.actorCertSerial)
                && at.equals(that.at)
                && Arrays.equals(signature, that.signature);
    }

    @Override
    public int hashCode() {
        return Objects.hash(seq, at, Arrays.hashCode(signature));
    }

    @Override
    public String toString() {
        return "GroupOpSignature[seq=" + seq + ", at=" + at + "]";
    }
}

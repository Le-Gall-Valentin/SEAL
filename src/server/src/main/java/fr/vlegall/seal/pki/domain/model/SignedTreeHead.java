package fr.vlegall.seal.pki.domain.model;

import fr.vlegall.seal.crypto.Canonical;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Arrays;
import java.util.Objects;

/**
 * KEY-15, ADR 0059, PROTOCOL.md section 13 : tête de l'arbre du journal, {@code struct("SEAL-sth-v1", u64(treeSize),
 * bytes(rootHash), u64(timestamp))}, que l'Autorité signe.
 */
public record SignedTreeHead(long treeSize, byte[] rootHash, Instant timestamp) {

    public static final String LABEL = "SEAL-sth-v1";

    public SignedTreeHead {
        if (treeSize < 0) {
            throw new IllegalArgumentException("taille négative");
        }
        rootHash = Objects.requireNonNull(rootHash, "rootHash").clone();
        // PROTOCOL.md 13 : la date signée est en millisecondes ; la date servie ne doit pas en différer.
        if (!Objects.requireNonNull(timestamp, "timestamp").equals(timestamp.truncatedTo(ChronoUnit.MILLIS))) {
            throw new IllegalArgumentException("date plus fine que la milliseconde");
        }
    }

    @Override
    public byte[] rootHash() {
        return rootHash.clone();
    }

    /** Les octets signés, par l'encodeur canonique (MSG-01). */
    public byte[] encode() {
        return Canonical.struct(
                LABEL, Canonical.u64(treeSize), Canonical.bytes(rootHash), Canonical.u64(timestamp.toEpochMilli()));
    }

    @Override
    public boolean equals(Object other) {
        return other instanceof SignedTreeHead head
                && treeSize == head.treeSize
                && Arrays.equals(rootHash, head.rootHash)
                && timestamp.equals(head.timestamp);
    }

    @Override
    public int hashCode() {
        return Objects.hash(treeSize, Arrays.hashCode(rootHash), timestamp);
    }

    @Override
    public String toString() {
        return "SignedTreeHead[treeSize=" + treeSize + ", timestamp=" + timestamp + "]";
    }
}

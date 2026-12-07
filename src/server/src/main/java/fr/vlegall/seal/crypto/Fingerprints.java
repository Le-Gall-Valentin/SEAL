package fr.vlegall.seal.crypto;

import java.util.HexFormat;
import java.util.Objects;

/**
 * KEY-52, ADR 0054 (décision 8) : empreinte d'une clé d'identité, {@code SHA-256(struct("SEAL-fpr-v1",
 * bytes(ikPublic)))} en 64 caractères hexadécimaux majuscules (PROTOCOL.md, section 4.6).
 */
public final class Fingerprints {

    private static final String LABEL = "SEAL-fpr-v1";
    private static final HexFormat HEX = HexFormat.of().withUpperCase();

    private Fingerprints() {}

    /** Empreinte d'une IK Ed25519 de 32 octets ; toute autre longueur est refusée. */
    public static String of(byte[] ikPublic) {
        return HEX.formatHex(Digests.sha256(encoded(ikPublic)));
    }

    /** Octets canoniques hachés par {@link #of(byte[])}. */
    static byte[] encoded(byte[] ikPublic) {
        Objects.requireNonNull(ikPublic, "ikPublic");
        if (ikPublic.length != Ed25519.PUBLIC_KEY_BYTES) {
            throw new IllegalArgumentException("clé d'identité de 32 octets attendue");
        }
        return Canonical.struct(LABEL, Canonical.bytes(ikPublic));
    }
}

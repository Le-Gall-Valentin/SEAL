package fr.vlegall.seal.messaging.domain.model;

import java.util.Arrays;

/**
 * CDC 7.3, PROTOCOL.md 6.1 : suites d'un message et taille de leur {@code enc}. La suite X-Wing (MSG-50, ADR 0060) ne
 * change que le KEM de HPKE ; la signature reste Ed25519 sous les deux (MSG-51).
 */
public enum MessageSuite {
    X25519("SEAL1-X25519-A256GCM-ED25519", 32),
    XWING("SEAL1-XWING-A256GCM-ED25519", 1120);

    private final String label;
    private final int encBytes;

    MessageSuite(String label, int encBytes) {
        this.label = label;
        this.encBytes = encBytes;
    }

    /** Le nom de la suite, tel qu'écrit dans l'enveloppe et haché dans son empreinte. */
    public String label() {
        return label;
    }

    /** Taille de {@code enc}, la clé encapsulée d'un destinataire. */
    public int encBytes() {
        return encBytes;
    }

    /** La suite de ce nom ; une autre lève {@link MessageException.Invalid}. */
    public static MessageSuite of(String label) {
        return Arrays.stream(values())
                .filter(suite -> suite.label.equals(label))
                .findFirst()
                .orElseThrow(MessageException.Invalid::new);
    }
}

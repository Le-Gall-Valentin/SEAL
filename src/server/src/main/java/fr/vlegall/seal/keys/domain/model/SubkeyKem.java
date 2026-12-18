package fr.vlegall.seal.keys.domain.model;

import java.util.Arrays;

/**
 * Mécanisme d'encapsulation d'une sous-clé (KEY-05, PROTOCOL.md section 4.4) : le nom que porte la liaison signée et
 * la taille de sa clé publique (ADR 0025, point 7 ; MSG-50, ADR 0060).
 */
public enum SubkeyKem {
    /** Encapsulation X25519 (DHKEM de HPKE), clé publique brute de 32 octets. */
    X25519("DHKEM-X25519-HKDF-SHA256", 32),

    /** MSG-50, ADR 0060 : X-Wing, pk_M de ML-KEM-768 (1 184 octets) suivie de pk_X de X25519 (32 octets). */
    X_WING("X-WING", 1216);

    /** Les noms admis, pour la validation des requêtes ; un test le compare aux valeurs de l'énumération. */
    public static final String NAME_PATTERN = "^(DHKEM-X25519-HKDF-SHA256|X-WING)$";

    /** Bornes de la taille d'une clé publique, tous mécanismes confondus, pour la validation des requêtes. */
    public static final int MIN_PUBLIC_KEY_BYTES = 32;

    public static final int MAX_PUBLIC_KEY_BYTES = 1216;

    private final String wireName;
    private final int publicKeyBytes;

    SubkeyKem(String wireName, int publicKeyBytes) {
        this.wireName = wireName;
        this.publicKeyBytes = publicKeyBytes;
    }

    /** Le nom signé dans la liaison et servi par l'API. */
    public String wireName() {
        return wireName;
    }

    /** Taille de la clé publique, en octets. */
    public int publicKeyBytes() {
        return publicKeyBytes;
    }

    /** Le mécanisme de ce nom ; un nom inconnu lève {@link IllegalArgumentException}. */
    public static SubkeyKem of(String wireName) {
        return Arrays.stream(values())
                .filter(kem -> kem.wireName.equals(wireName))
                .findFirst()
                .orElseThrow(() -> new IllegalArgumentException("mécanisme d'encapsulation inconnu"));
    }
}

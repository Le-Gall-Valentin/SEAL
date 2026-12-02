package fr.vlegall.seal.messaging.domain.model;

/** NR-04 : type d'un accusé, avec son code de la structure signée. */
public enum ReceiptKind {
    /** Message déchiffré et vérifié. */
    DELIVERED(1),
    /** Message affiché. */
    READ(2);

    private final int code;

    ReceiptKind(int code) {
        this.code = code;
    }

    public int code() {
        return code;
    }

    public static ReceiptKind fromCode(int code) {
        for (ReceiptKind kind : values()) {
            if (kind.code == code) {
                return kind;
            }
        }
        throw new IllegalArgumentException("type d'accusé inconnu");
    }
}

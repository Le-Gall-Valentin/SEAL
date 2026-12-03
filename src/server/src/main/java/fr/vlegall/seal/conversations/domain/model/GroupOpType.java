package fr.vlegall.seal.conversations.domain.model;

/**
 * GRP-10 : type d'une opération de groupe, avec son code de la structure signée (CDC 8.2), et les bornes du nombre de
 * cibles que l'ADR 0051 (décision 3) fixe pour chacun.
 */
public enum GroupOpType {
    /** Membres initiaux, créateur compris. */
    CREATE(1, 2, Conversation.MAX_MEMBERS),
    /** Arrivants. */
    ADD(2, 1, Conversation.MAX_NEWCOMERS),
    /** Le membre retiré seul. */
    REMOVE(3, 1, 1),
    /** Aucune cible : l'acteur part. */
    LEAVE(4, 0, 0),
    /** Aucune cible : le nom change. */
    RENAME(5, 0, 0);

    private final int code;
    private final int minTargets;
    private final int maxTargets;

    GroupOpType(int code, int minTargets, int maxTargets) {
        this.code = code;
        this.minTargets = minTargets;
        this.maxTargets = maxTargets;
    }

    public int code() {
        return code;
    }

    /** ADR 0051, décision 3 : le nombre de cibles admis pour ce type. */
    public boolean admitsTargets(int count) {
        return count >= minTargets && count <= maxTargets;
    }

    /** CREATE et RENAME portent un nom ; les autres, un nom vide. */
    public boolean named() {
        return this == CREATE || this == RENAME;
    }

    public static GroupOpType fromCode(int code) {
        for (GroupOpType type : values()) {
            if (type.code == code) {
                return type;
            }
        }
        throw new IllegalArgumentException("type d'opération de groupe inconnu");
    }
}

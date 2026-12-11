package fr.vlegall.seal.conversations.domain.model;

import java.util.Objects;
import java.util.OptionalLong;

/**
 * CNV-04, CNV-05 : arrivée d'un membre ({@code joinedSeq}) et pointeur de lecture ({@code lastReadSeq}) dans sa dernière
 * appartenance ; CNV-07 : {@code leftSeq}, le {@code serverSeq} de son départ, s'il est parti.
 */
public record ReadState(long joinedSeq, long lastReadSeq, OptionalLong leftSeq) {

    public ReadState {
        Objects.requireNonNull(leftSeq, "leftSeq");
    }

    /** Un membre actif. */
    public ReadState(long joinedSeq, long lastReadSeq) {
        this(joinedSeq, lastReadSeq, OptionalLong.empty());
    }

    public boolean left() {
        return leftSeq.isPresent();
    }

    /** CNV-07 : le dernier {@code serverSeq} visible : le départ, ou {@link Long#MAX_VALUE} pour un membre actif. */
    public long ceilingSeq() {
        return leftSeq.orElse(Long.MAX_VALUE);
    }
}

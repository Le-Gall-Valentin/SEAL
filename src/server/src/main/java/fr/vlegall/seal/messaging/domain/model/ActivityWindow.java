package fr.vlegall.seal.messaging.domain.model;

import java.util.Objects;
import java.util.UUID;

/**
 * CNV-04 : ce qu'un membre voit d'une conversation : les messages postérieurs à son arrivée ({@code joinedSeq}), et ses
 * non-lus au-delà de {@code unreadFloor}, le plus grand de son arrivée et de son pointeur ; rien au-delà de
 * {@code ceilingSeq}, son départ (CNV-07), ou {@link Long#MAX_VALUE} s'il est actif.
 */
public record ActivityWindow(UUID conversationId, long joinedSeq, long unreadFloor, long ceilingSeq) {

    public ActivityWindow {
        Objects.requireNonNull(conversationId, "conversationId");
        if (joinedSeq < 0 || unreadFloor < joinedSeq || ceilingSeq < joinedSeq) {
            throw new IllegalArgumentException("fenêtre de lecture hors des bornes");
        }
    }
}

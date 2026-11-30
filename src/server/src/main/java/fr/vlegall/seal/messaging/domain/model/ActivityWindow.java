package fr.vlegall.seal.messaging.domain.model;

import java.util.Objects;
import java.util.UUID;

/**
 * CNV-04 : ce qu'un membre voit d'une conversation : les messages postérieurs à son arrivée ({@code joinedSeq}), et ses
 * non-lus au-delà de {@code unreadFloor}, le plus grand de son arrivée et de son pointeur.
 */
public record ActivityWindow(UUID conversationId, long joinedSeq, long unreadFloor) {

    public ActivityWindow {
        Objects.requireNonNull(conversationId, "conversationId");
        if (joinedSeq < 0 || unreadFloor < joinedSeq) {
            throw new IllegalArgumentException("fenêtre de lecture hors des bornes");
        }
    }
}

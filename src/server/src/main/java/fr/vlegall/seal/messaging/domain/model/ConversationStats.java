package fr.vlegall.seal.messaging.domain.model;

import java.time.Instant;
import java.util.Objects;
import java.util.Optional;

/** FRD-10 : date du dernier message d'une conversation, et nombre de messages reçus depuis une date. */
public record ConversationStats(Optional<Instant> last, int count) {

    public ConversationStats {
        Objects.requireNonNull(last, "last");
        if (count < 0) {
            throw new IllegalArgumentException("count");
        }
    }
}

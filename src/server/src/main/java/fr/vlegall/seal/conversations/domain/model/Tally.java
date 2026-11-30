package fr.vlegall.seal.conversations.domain.model;

import java.time.Instant;
import java.util.Objects;
import java.util.Optional;

/** FRD-10 : date du dernier message d'une conversation, et nombre de messages reçus sur la période demandée. */
public record Tally(Optional<Instant> last, int count) {

    public Tally {
        Objects.requireNonNull(last, "last");
    }
}

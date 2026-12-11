package fr.vlegall.seal.friends.domain.model;

import fr.vlegall.seal.common.UserId;
import java.time.Instant;
import java.util.Objects;

/** FRD-12 : un compte bloqué et la date du blocage, vus depuis qui l'a posé. */
public record Block(UserId blocked, Instant blockedAt) {

    public Block {
        Objects.requireNonNull(blocked, "blocked");
        Objects.requireNonNull(blockedAt, "blockedAt");
    }
}

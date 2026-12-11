package fr.vlegall.seal.friends.domain.model;

import fr.vlegall.seal.common.UserId;
import java.time.Instant;
import java.util.Objects;

/** FRD-12, ADR 0056 (décision 6) : ligne de la liste des blocages, sans nom affiché (API-01, ADR 0037). */
public record BlockedUser(UserId user, String username, Instant blockedAt) {

    public BlockedUser {
        Objects.requireNonNull(user, "user");
        Objects.requireNonNull(username, "username");
        Objects.requireNonNull(blockedAt, "blockedAt");
    }
}

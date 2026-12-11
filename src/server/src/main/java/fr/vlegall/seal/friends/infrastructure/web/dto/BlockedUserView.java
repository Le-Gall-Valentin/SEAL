package fr.vlegall.seal.friends.infrastructure.web.dto;

import fr.vlegall.seal.friends.domain.model.BlockedUser;
import java.time.Instant;
import java.util.UUID;

/** FRD-12, ADR 0056 (décision 6) : sans nom affiché (API-01, ADR 0037). */
public record BlockedUserView(UUID userId, String username, Instant blockedAt) {

    public static BlockedUserView of(BlockedUser blocked) {
        return new BlockedUserView(blocked.user().value(), blocked.username(), blocked.blockedAt());
    }
}

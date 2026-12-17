package fr.vlegall.seal.friends.application.handler;

import static org.assertj.core.api.Assertions.assertThat;

import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.friends.domain.model.UserPair;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class SeedFriendshipHandlerTest {

    private static final Instant NOW = Instant.parse("2026-12-17T12:00:00Z");

    private final InMemoryFriends friends = new InMemoryFriends();
    private final SeedFriendshipHandler handler =
            new SeedFriendshipHandler(friends.friendships(), Clock.fixed(NOW, ZoneOffset.UTC));

    @Test
    @DisplayName("OPS-04 : deux comptes semés deviennent amis, sans invitation ; un second semis ne change rien")
    void ops04BefriendIsIdempotent() {
        UserId alice = new UserId(UUID.randomUUID());
        UserId bob = new UserId(UUID.randomUUID());

        assertThat(handler.befriend(alice, bob)).isTrue();
        assertThat(handler.befriend(bob, alice)).isFalse();

        assertThat(friends.friendships).containsExactly(java.util.Map.entry(UserPair.of(alice, bob), NOW));
        assertThat(friends.requests).isEmpty();
    }
}

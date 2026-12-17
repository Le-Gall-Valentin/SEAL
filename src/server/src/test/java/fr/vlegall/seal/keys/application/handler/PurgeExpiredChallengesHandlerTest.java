package fr.vlegall.seal.keys.application.handler;

import static org.assertj.core.api.Assertions.assertThat;

import fr.vlegall.seal.common.UserId;
import java.time.Duration;
import java.time.Instant;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class PurgeExpiredChallengesHandlerTest {

    private static final Instant NOW = Instant.parse("2026-12-17T03:00:00Z");

    private final InMemoryChallenges challenges = new InMemoryChallenges();
    private final PurgeExpiredChallengesHandler handler = new PurgeExpiredChallengesHandler(challenges);

    @Test
    @DisplayName("DATA-06, ADR 0058 (décision 5) : un défi expiré depuis plus de 24 heures est purgé, pas les autres")
    void data06OnlyChallengesExpiredForMoreThanADayArePurged() {
        challenges.renew(
                new UserId(UUID.randomUUID()),
                new byte[] {1},
                NOW.minus(Duration.ofHours(24)).minusSeconds(1));
        challenges.renew(new UserId(UUID.randomUUID()), new byte[] {2}, NOW.minus(Duration.ofHours(23)));
        challenges.renew(new UserId(UUID.randomUUID()), new byte[] {3}, NOW.plusSeconds(60));

        assertThat(handler.purge(NOW)).isEqualTo(1);
        assertThat(challenges.live.values())
                .extracting(InMemoryChallenges.Stored::expiresAt)
                .containsExactlyInAnyOrder(NOW.minus(Duration.ofHours(23)), NOW.plusSeconds(60));
        assertThat(handler.name()).isEqualTo("key_challenges");
    }
}

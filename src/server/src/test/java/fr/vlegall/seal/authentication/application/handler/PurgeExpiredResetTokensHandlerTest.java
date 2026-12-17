package fr.vlegall.seal.authentication.application.handler;

import static org.assertj.core.api.Assertions.assertThat;

import fr.vlegall.seal.common.UserId;
import java.time.Duration;
import java.time.Instant;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class PurgeExpiredResetTokensHandlerTest {

    private static final Instant NOW = Instant.parse("2026-12-17T03:00:00Z");

    private final PasswordFixture fixture = new PasswordFixture();
    private final PurgeExpiredResetTokensHandler handler = new PurgeExpiredResetTokensHandler(fixture.tokens);

    private void linkExpiringAt(Instant expiresAt) {
        fixture.rows.add(new PasswordFixture.Row(
                UUID.randomUUID(), new UserId(UUID.randomUUID()), new byte[] {1}, expiresAt, null));
    }

    @Test
    @DisplayName("DATA-06, ADR 0058 (décision 5) : un lien expiré depuis plus de 24 heures est purgé, pas les autres")
    void data06OnlyLinksExpiredForMoreThanADayArePurged() {
        linkExpiringAt(NOW.minus(Duration.ofHours(24)).minusSeconds(1));
        linkExpiringAt(NOW.minus(Duration.ofHours(23)));
        linkExpiringAt(NOW.plusSeconds(60));

        assertThat(handler.purge(NOW)).isEqualTo(1);
        assertThat(fixture.rows)
                .extracting(PasswordFixture.Row::expiresAt)
                .containsExactly(NOW.minus(Duration.ofHours(23)), NOW.plusSeconds(60));
        assertThat(handler.name()).isEqualTo("password_reset_tokens");
    }
}

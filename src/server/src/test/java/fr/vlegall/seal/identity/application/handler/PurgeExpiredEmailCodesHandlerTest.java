package fr.vlegall.seal.identity.application.handler;

import static org.assertj.core.api.Assertions.assertThat;

import fr.vlegall.seal.common.UserId;
import java.time.Duration;
import java.time.Instant;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class PurgeExpiredEmailCodesHandlerTest {

    private static final Instant NOW = Instant.parse("2026-12-17T03:00:00Z");

    private final InMemoryIdentity identity = new InMemoryIdentity();
    private final PurgeExpiredEmailCodesHandler handler = new PurgeExpiredEmailCodesHandler(identity.emailCodes());

    private void codeExpiringAt(Instant expiresAt) {
        identity.emailCodes()
                .renew(new UserId(UUID.randomUUID()), new byte[] {1}, expiresAt.minusSeconds(600), expiresAt);
    }

    @Test
    @DisplayName("DATA-06, ADR 0058 (décision 5) : un code expiré depuis plus de 24 heures est purgé, pas les autres")
    void data06OnlyCodesExpiredForMoreThanADayArePurged() {
        codeExpiringAt(NOW.minus(Duration.ofHours(24)).minusSeconds(1));
        codeExpiringAt(NOW.minus(Duration.ofHours(23)));
        codeExpiringAt(NOW.plusSeconds(60));

        assertThat(handler.purge(NOW)).isEqualTo(1);
        assertThat(identity.codes)
                .extracting(InMemoryIdentity.StoredCode::expiresAt)
                .containsExactly(NOW.minus(Duration.ofHours(23)), NOW.plusSeconds(60));
        assertThat(handler.name()).isEqualTo("email_codes");
    }
}

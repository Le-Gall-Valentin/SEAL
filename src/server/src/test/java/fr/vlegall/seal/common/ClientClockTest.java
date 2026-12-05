package fr.vlegall.seal.common;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Duration;
import java.time.Instant;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

@DisplayName("MSG-25, ADR 0053 (décision 12) : horloge du client")
class ClientClockTest {

    private static final Instant NOW = Instant.parse("2026-12-04T10:00:00Z");

    @Test
    @DisplayName("MSG-25 : 5 minutes d'écart au plus, strictement, avant comme après")
    void msg25ToleranceIsStrict() {
        assertThat(ClientClock.TOLERANCE).isEqualTo(Duration.ofMinutes(5));
        assertThat(ClientClock.isFresh(NOW.minusSeconds(299), NOW)).isTrue();
        assertThat(ClientClock.isFresh(NOW.plusSeconds(299), NOW)).isTrue();
        assertThat(ClientClock.isFresh(NOW.minus(ClientClock.TOLERANCE), NOW)).isFalse();
        assertThat(ClientClock.isFresh(NOW.plus(ClientClock.TOLERANCE), NOW)).isFalse();
    }
}

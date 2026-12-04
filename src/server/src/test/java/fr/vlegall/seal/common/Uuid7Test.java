package fr.vlegall.seal.common;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Duration;
import java.time.Instant;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

@DisplayName("MSG-25, ADR 0051 (décision 1) : date et fraîcheur d'un UUIDv7")
class Uuid7Test {

    private static final Instant NOW = Instant.parse("2026-12-04T10:00:00Z");
    private static final Duration FIVE_MINUTES = Duration.ofMinutes(5);

    private static UUID minted(Instant at) {
        return new UUID((at.toEpochMilli() << 16) | 0x7000L, 0x8000_0000_0000_0001L);
    }

    @Test
    @DisplayName("MSG-25 : la date tient dans les 48 premiers bits ; strictement moins de 5 minutes, avant comme après")
    void msg25FreshnessIsStrict() {
        assertThat(Uuid7.mintedAt(minted(NOW))).isEqualTo(NOW);
        assertThat(Uuid7.isFresh(minted(NOW.minusSeconds(299)), NOW, FIVE_MINUTES))
                .isTrue();
        assertThat(Uuid7.isFresh(minted(NOW.plusSeconds(299)), NOW, FIVE_MINUTES))
                .isTrue();
        assertThat(Uuid7.isFresh(minted(NOW.minus(FIVE_MINUTES)), NOW, FIVE_MINUTES))
                .isFalse();
        assertThat(Uuid7.isFresh(minted(NOW.plus(FIVE_MINUTES)), NOW, FIVE_MINUTES))
                .isFalse();
    }

    @Test
    @DisplayName("ADR 0051 (décision 1) : un UUID d'une autre version n'est pas un UUIDv7")
    void adr0051OtherVersionsAreNotV7() {
        assertThat(Uuid7.isV7(minted(NOW))).isTrue();
        assertThat(Uuid7.isV7(UUID.fromString("6f1c1e8a-3b1d-4c4e-9f00-000000000001")))
                .isFalse();
    }
}

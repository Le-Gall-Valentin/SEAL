package fr.vlegall.seal.pki.domain.model;

import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.Instant;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

@DisplayName("KEY-15 : tête signée du journal de transparence")
class SignedTreeHeadTest {

    @Test
    @DisplayName("KEY-15 : une date plus fine que la milliseconde est refusée, comme pour la CRL (PROTOCOL.md 13)")
    void key15TimestampIsInMilliseconds() {
        Instant nanos = Instant.parse("2026-12-17T12:00:00.123456789Z");

        assertThatThrownBy(() -> new SignedTreeHead(1, new byte[32], nanos))
                .isInstanceOf(IllegalArgumentException.class);
    }
}

package fr.vlegall.seal.pki.application.handler;

import static org.assertj.core.api.Assertions.assertThat;

import fr.vlegall.seal.crypto.Ed25519;
import fr.vlegall.seal.pki.application.port.in.TransparencyQuery;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

@DisplayName("KEY-15 : têtes et preuves du journal de transparence")
class TransparencyHandlerTest {

    private final TestAuthority ca = new TestAuthority();
    private final InMemoryTransparencyLog log = new InMemoryTransparencyLog();

    @Test
    @DisplayName(
            "KEY-15 : la tête est datée à la milliseconde, celle des octets signés, même sous une horloge plus fine")
    void key15HeadIsDatedInMilliseconds() {
        log.record(new byte[16], new byte[32], Instant.EPOCH);
        Clock clock = Clock.fixed(Instant.parse("2026-12-17T12:00:00.123456789Z"), ZoneOffset.UTC);

        TransparencyQuery.SignedHead signed = new TransparencyHandler(ca, log, clock).head();

        assertThat(signed.head().timestamp()).isEqualTo(Instant.parse("2026-12-17T12:00:00.123Z"));
        assertThat(Ed25519.verify(ca.publicKey(), signed.head().encode(), signed.signature()))
                .isTrue();
    }
}

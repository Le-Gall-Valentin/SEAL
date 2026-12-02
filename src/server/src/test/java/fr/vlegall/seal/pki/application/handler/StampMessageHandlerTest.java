package fr.vlegall.seal.pki.application.handler;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import fr.vlegall.seal.crypto.Ed25519;
import fr.vlegall.seal.pki.application.port.in.SignedTimestamp;
import fr.vlegall.seal.pki.domain.model.TimestampToken;
import java.time.Instant;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/** NR-03 : l'Autorité signe le jeton d'horodatage d'un message accepté (CDC 9, ADR 0049). */
@DisplayName("NR-03 : signature du jeton d'horodatage")
class StampMessageHandlerTest {

    private static final UUID MESSAGE = UUID.fromString("0192f7a2-3c4d-7e5f-8a6b-1c2d3e4f5a6b");
    private static final UUID CONVERSATION = UUID.fromString("0192f7a2-0000-7abc-9def-000000000001");
    private static final UUID SENDER = UUID.fromString("0192f7a1-ffff-7000-8000-00000000a11c");
    private static final byte[] HASH = new byte[32];
    private static final Instant AT = Instant.parse("2026-12-02T10:00:00.123Z");

    private final TestAuthority ca = new TestAuthority();
    private final StampMessageHandler handler = new StampMessageHandler(ca);

    @Test
    @DisplayName("NR-03 : le jeton signé par l'Autorité se vérifie avec sa clé publique")
    void nr03TokenIsSignedByTheAuthority() {
        SignedTimestamp stamp = handler.stamp(MESSAGE, CONVERSATION, SENDER, HASH, AT, 7);

        byte[] expected = new TimestampToken(MESSAGE, CONVERSATION, SENDER, HASH, AT, 7).encode();
        assertThat(stamp.token()).isEqualTo(expected);
        assertThat(Ed25519.verify(ca.publicKey(), expected, stamp.signature())).isTrue();
    }

    @Test
    @DisplayName("NR-03 : une heure hors milliseconde n'est pas signée")
    void nr03RefusesASubMillisecondInstant() {
        Instant late = AT.plusNanos(1);

        assertThatThrownBy(() -> handler.stamp(MESSAGE, CONVERSATION, SENDER, HASH, late, 7))
                .isInstanceOf(IllegalArgumentException.class);
    }
}

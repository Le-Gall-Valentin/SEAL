package fr.vlegall.seal.messaging.domain.model;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Instant;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

@DisplayName("MSG-24 : message stocké")
class MessageTest {

    @Test
    @DisplayName("SEC-21 : toString nomme le message, pas son enveloppe ni ses octets")
    void sec21ToStringOmitsTheEnvelope() {
        UUID id = UUID.fromString("0192f7a2-3c4d-7e5f-8a6b-1c2d3e4f5a6b");
        Message message = new Message(
                id,
                UUID.fromString("0193a1b2-0000-7000-8000-000000000001"),
                2,
                UUID.fromString("0192f7a1-0000-7000-8000-0000000000a1"),
                1,
                new byte[16],
                "{\"ciphertext\":\"c2VjcmV0\"}",
                new byte[32],
                Instant.EPOCH,
                new MessageTimestamp(new byte[] {1}, new byte[64]));

        assertThat(message.toString())
                .contains(id.toString())
                .doesNotContain("ciphertext")
                .doesNotContain("[B@");
    }
}

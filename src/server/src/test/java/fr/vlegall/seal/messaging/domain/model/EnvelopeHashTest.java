package fr.vlegall.seal.messaging.domain.model;

import static org.assertj.core.api.Assertions.assertThat;

import fr.vlegall.seal.messaging.application.EnvelopeReader;
import fr.vlegall.seal.support.ProtocolVectors;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Base64;
import java.util.Collections;
import java.util.List;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.JsonNode;

class EnvelopeHashTest {

    private static final ProtocolVectors VECTORS = ProtocolVectors.envelope();
    private static final Instant RECEIVED_AT =
            Instant.ofEpochMilli(Long.parseLong(VECTORS.value("receivedAt").asString()));
    private static final VisibleEnvelope ENVELOPE = EnvelopeReader.read(VECTORS.value("envelope"), RECEIVED_AT);

    @Test
    @DisplayName("CDC 9, ADR 0046 (point 2) : envelopeHash égale celui des vecteurs")
    void adr0046HashMatchesTheVector() {
        JsonNode expected = VECTORS.value("envelopeHash");

        assertThat(EnvelopeHash.of(ENVELOPE)).isEqualTo(Base64.getUrlDecoder().decode(expected.asString()));
    }

    @Test
    @DisplayName("CDC 9 : le tri suit l'ordre des octets, non signé : 0x80… vient après 0x7f…")
    void cdc9SortIsUnsigned() {
        JsonNode sorting = VECTORS.value("envelopeHashSorting");
        VisibleEnvelope envelope = EnvelopeReader.read(sorting.get("envelope"), RECEIVED_AT);

        assertThat(EnvelopeHash.of(envelope))
                .isEqualTo(Base64.getUrlDecoder()
                        .decode(sorting.get("envelopeHash").asString()));
    }

    @Test
    @DisplayName("CDC 9 : les encapsulations sont triées par recipientId ; leur ordre dans l'enveloppe ne compte pas")
    void cdc9WrapsAreSortedByRecipient() {
        List<Wrap> reversed = new ArrayList<>(ENVELOPE.wraps());
        Collections.reverse(reversed);
        VisibleEnvelope permuted = new VisibleEnvelope(
                ENVELOPE.suite(),
                ENVELOPE.messageId(),
                ENVELOPE.conversationId(),
                ENVELOPE.senderId(),
                ENVELOPE.senderCertSerial(),
                ENVELOPE.nonce(),
                ENVELOPE.ciphertext(),
                reversed,
                ENVELOPE.json());

        assertThat(EnvelopeHash.of(permuted)).isEqualTo(EnvelopeHash.of(ENVELOPE));
    }

    @Test
    @DisplayName("CDC 9 : un octet du chiffré change l'empreinte")
    void cdc9OneByteChangesTheHash() {
        byte[] ciphertext = ENVELOPE.ciphertext();
        ciphertext[0] ^= 1;
        VisibleEnvelope altered = new VisibleEnvelope(
                ENVELOPE.suite(),
                ENVELOPE.messageId(),
                ENVELOPE.conversationId(),
                ENVELOPE.senderId(),
                ENVELOPE.senderCertSerial(),
                ENVELOPE.nonce(),
                ciphertext,
                ENVELOPE.wraps(),
                ENVELOPE.json());

        assertThat(EnvelopeHash.of(altered))
                .isNotEqualTo(EnvelopeHash.of(ENVELOPE))
                .hasSize(32);
    }

    @Test
    @DisplayName("MSG-50, ADR 0046 : l'empreinte d'une enveloppe X-Wing porte sa suite, comme celle des vecteurs")
    void msg50XWingHashMatchesTheVector() {
        ProtocolVectors xwing = ProtocolVectors.xwing();
        JsonNode message = xwing.value("message");
        Instant receivedAt =
                Instant.ofEpochMilli(message.get("serverReceivedAt").asLong());
        VisibleEnvelope envelope = EnvelopeReader.read(message.get("envelope"), receivedAt);

        assertThat(envelope.suite()).isEqualTo(MessageSuite.XWING);
        assertThat(EnvelopeHash.of(envelope))
                .isEqualTo(Base64.getUrlDecoder()
                        .decode(message.get("envelopeHash").asString()));
    }
}

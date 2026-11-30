package fr.vlegall.seal.messaging.application.handler;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import fr.vlegall.seal.messaging.application.port.in.EnvelopeHeader;
import fr.vlegall.seal.messaging.domain.model.MessageException;
import fr.vlegall.seal.support.ProtocolVectors;
import java.time.Instant;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

@DisplayName("MSG-21 : lecture de l'en-tête d'une enveloppe")
class EnvelopeQueryHandlerTest {

    private static final ProtocolVectors VECTORS = ProtocolVectors.envelope();
    private static final JsonNode ENVELOPE = VECTORS.value("envelope");
    private static final Instant AT =
            Instant.ofEpochMilli(Long.parseLong(VECTORS.value("receivedAt").asString()));

    private final EnvelopeQueryHandler handler =
            new EnvelopeQueryHandler(JsonMapper.builder().build());

    @Test
    @DisplayName("MSG-21 : l'en-tête des vecteurs, destinataires compris, et l'enveloppe rendue en JSON")
    void msg21HeaderOfTheVector() {
        EnvelopeHeader header = handler.read(ENVELOPE.toString(), AT);

        assertThat(header.messageId())
                .isEqualTo(UUID.fromString(ENVELOPE.get("messageId").asString()));
        assertThat(header.senderId())
                .isEqualTo(UUID.fromString(ENVELOPE.get("senderId").asString()));
        assertThat(header.recipientIds()).hasSize(ENVELOPE.get("wraps").size());
        assertThat(header.json()).contains(ENVELOPE.get("ciphertext").asString());
    }

    @Test
    @DisplayName("MSG-21, SEC-01 : une clé en double ou un octet après l'objet sont refusés (lecture stricte)")
    void msg21StrictReading() {
        String json = ENVELOPE.toString();
        String duplicated = json.replaceFirst("\\{", "{\"v\":1,");

        assertThatThrownBy(() -> handler.read(duplicated, AT)).isInstanceOf(MessageException.Invalid.class);
        assertThatThrownBy(() -> handler.read(json + " {}", AT)).isInstanceOf(MessageException.Invalid.class);
    }
}

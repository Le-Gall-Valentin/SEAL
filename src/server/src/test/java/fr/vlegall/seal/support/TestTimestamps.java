package fr.vlegall.seal.support;

import static org.assertj.core.api.Assertions.assertThat;

import fr.vlegall.seal.crypto.Ed25519;
import fr.vlegall.seal.pki.domain.model.TimestampToken;
import java.time.Instant;
import java.util.Base64;
import java.util.Set;
import java.util.UUID;
import tools.jackson.databind.JsonNode;

/** NR-03 : contrôle, dans les tests d'intégration, d'un jeton d'horodatage rendu en JSON (ADR 0049). */
public final class TestTimestamps {

    private static final Set<String> FIELDS = Set.of(
            "messageId", "conversationId", "senderId", "envelopeHash", "serverReceivedAt", "serverSeq", "signature");

    private TestTimestamps() {}

    /**
     * Le jeton porte exactement ses champs, ceux du message ({@code serverSeq}, {@code serverReceivedAt}, en-tête de
     * l'enveloppe), et la clé publique de l'Autorité vérifie sa signature sur les octets canoniques recalculés.
     */
    public static void assertSigned(
            JsonNode token, JsonNode envelope, long serverSeq, String serverReceivedAt, byte[] authority) {
        assertThat(token.propertyNames()).containsExactlyInAnyOrderElementsOf(FIELDS);
        assertThat(token.get("messageId").asString())
                .isEqualTo(envelope.get("messageId").asString());
        assertThat(token.get("conversationId").asString())
                .isEqualTo(envelope.get("conversationId").asString());
        assertThat(token.get("senderId").asString())
                .isEqualTo(envelope.get("senderId").asString());
        assertThat(token.get("serverSeq").asLong()).isEqualTo(serverSeq);
        assertThat(token.get("serverReceivedAt").asString()).isEqualTo(serverReceivedAt);
        byte[] encoded = new TimestampToken(
                        UUID.fromString(token.get("messageId").asString()),
                        UUID.fromString(token.get("conversationId").asString()),
                        UUID.fromString(token.get("senderId").asString()),
                        Base64.getUrlDecoder().decode(token.get("envelopeHash").asString()),
                        Instant.parse(token.get("serverReceivedAt").asString()),
                        token.get("serverSeq").asLong())
                .encode();
        byte[] signature = Base64.getUrlDecoder().decode(token.get("signature").asString());
        assertThat(Ed25519.verify(authority, encoded, signature)).isTrue();
    }
}

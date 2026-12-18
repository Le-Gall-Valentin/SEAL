package fr.vlegall.seal.messaging.application;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import fr.vlegall.seal.common.ErrorCode;
import fr.vlegall.seal.messaging.domain.model.MessageException;
import fr.vlegall.seal.messaging.domain.model.MessageSuite;
import fr.vlegall.seal.messaging.domain.model.VisibleEnvelope;
import fr.vlegall.seal.support.ProtocolVectors;
import java.time.Duration;
import java.time.Instant;
import java.util.Set;
import java.util.UUID;
import java.util.function.Consumer;
import java.util.stream.Stream;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.MethodSource;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.node.ArrayNode;
import tools.jackson.databind.node.ObjectNode;

class EnvelopeReaderTest {

    private static final ProtocolVectors VECTORS = ProtocolVectors.envelope();
    private static final JsonNode ENVELOPE = VECTORS.value("envelope");
    private static final Instant RECEIVED_AT =
            Instant.ofEpochMilli(Long.parseLong(VECTORS.value("receivedAt").asString()));

    /** Falsifications que le serveur voit sans clé : schéma, tailles, identifiants (MSG-21, MSG-25). */
    private static final Set<String> VISIBLE_FORGERIES = Set.of(
            "un champ inconnu dans l'enveloppe",
            "un champ inconnu dans l'encapsulation de Bob",
            "le messageId en majuscules",
            "51 encapsulations pour 51 destinataires distincts (MSG-21)",
            "deux encapsulations pour Bob (MSG-21)",
            "un chiffré de 24 577 octets, pourtant signé (MSG-21)",
            "un messageId UUIDv4, pourtant signé",
            "un messageId de version 8, daté de sentAt, pourtant signé",
            "un messageId de variante 11, daté de sentAt, pourtant signé");

    static Stream<JsonNode> accepted() {
        return VECTORS.cases("accepted");
    }

    static Stream<JsonNode> visibleForgeries() {
        return VECTORS.cases("forgeries")
                .filter(forgery ->
                        VISIBLE_FORGERIES.contains(forgery.get("name").asString()));
    }

    private static JsonNode altered(Consumer<ObjectNode> change) {
        ObjectNode copy = (ObjectNode) ENVELOPE.deepCopy();
        change.accept(copy);
        return copy;
    }

    private static void assertRefused(JsonNode envelope, Instant now) {
        assertThatThrownBy(() -> EnvelopeReader.read(envelope, now))
                .isInstanceOf(MessageException.class)
                .extracting(e -> ((MessageException) e).code())
                .isEqualTo(ErrorCode.VALIDATION_FAILED);
    }

    @Test
    @DisplayName("MSG-21 : l'enveloppe des vecteurs se lit, champ par champ, et garde son JSON")
    void msg21TheVectorEnvelopeReads() {
        VisibleEnvelope envelope = EnvelopeReader.read(ENVELOPE, RECEIVED_AT);

        assertThat(envelope.messageId())
                .isEqualTo(UUID.fromString(ENVELOPE.get("messageId").asString()));
        assertThat(envelope.senderId())
                .isEqualTo(UUID.fromString(ENVELOPE.get("senderId").asString()));
        assertThat(envelope.senderCertSerial()).hasSize(16);
        assertThat(envelope.wraps()).hasSize(ENVELOPE.get("wraps").size());
        assertThat(envelope.recipientIds()).contains(envelope.senderId());
        assertThat(envelope.json()).isEqualTo(ENVELOPE.toString());
    }

    @ParameterizedTest
    @MethodSource("accepted")
    @DisplayName("MSG-21 : chaque enveloppe acceptée des vecteurs se lit, chiffré de 24 576 octets compris")
    void msg21AcceptedEnvelopesRead(JsonNode accepted) {
        assertThat(EnvelopeReader.read(accepted.get("envelope"), RECEIVED_AT)).isNotNull();
    }

    @ParameterizedTest
    @MethodSource("visibleForgeries")
    @DisplayName("MSG-21, MSG-25 : chaque falsification visible du serveur est refusée en VALIDATION_FAILED")
    void msg21VisibleForgeriesAreRefused(JsonNode forgery) {
        assertRefused(forgery.get("envelope"), RECEIVED_AT);
    }

    @Test
    @DisplayName("MSG-25 : le messageId doit dater de moins de 5 minutes, avant comme après l'heure du serveur")
    void msg25MessageIdWithinFiveMinutes() {
        Instant minted = Instant.ofEpochMilli(
                UUID.fromString(ENVELOPE.get("messageId").asString()).getMostSignificantBits() >>> 16);

        assertThat(EnvelopeReader.read(
                        ENVELOPE, minted.plus(Duration.ofMinutes(5)).minusMillis(1)))
                .isNotNull();
        assertThat(EnvelopeReader.read(
                        ENVELOPE, minted.minus(Duration.ofMinutes(5)).plusMillis(1)))
                .isNotNull();
        assertRefused(ENVELOPE, minted.plus(Duration.ofMinutes(5)));
        assertRefused(ENVELOPE, minted.minus(Duration.ofMinutes(5)));
    }

    @Test
    @DisplayName(
            "MSG-21 : version, suite, types, base64url non canonique, tailles et listes hors du format sont refusés")
    void msg21MalformedEnvelopesAreRefused() {
        assertRefused(ENVELOPE.get("wraps"), RECEIVED_AT);
        assertRefused(altered(e -> e.put("v", 2)), RECEIVED_AT);
        assertRefused(altered(e -> e.put("v", "1")), RECEIVED_AT);
        assertRefused(altered(e -> e.put("v", 1.0)), RECEIVED_AT);
        assertRefused(altered(e -> e.put("suite", "SEAL2-X25519-A256GCM-ED25519")), RECEIVED_AT);
        assertRefused(altered(e -> e.remove("nonce")), RECEIVED_AT);
        assertRefused(altered(e -> e.put("nonce", e.get("nonce").asString() + "=")), RECEIVED_AT);
        assertRefused(altered(e -> e.put("nonce", "AAAAAAAAAAAAAAAAAAAA")), RECEIVED_AT);
        assertRefused(altered(e -> e.put("senderCertSerial", "AAAA")), RECEIVED_AT);
        assertRefused(altered(e -> e.put("ciphertext", "AAAAAAAAAAAAAAAAAAAA")), RECEIVED_AT);
        assertRefused(altered(e -> e.put("conversationId", "pas-un-uuid")), RECEIVED_AT);
        assertRefused(altered(e -> e.putArray("wraps")), RECEIVED_AT);
        assertRefused(altered(e -> ((ObjectNode) ((ArrayNode) e.get("wraps")).get(0)).put("enc", "AAAA")), RECEIVED_AT);
        assertRefused(altered(e -> ((ObjectNode) ((ArrayNode) e.get("wraps")).get(0)).put("ekId", 16)), RECEIVED_AT);
        assertRefused(altered(e -> e.put("wraps", "pas une liste")), RECEIVED_AT);
        assertRefused(
                altered(e -> e.put(
                        "conversationId", e.get("conversationId").asString().toUpperCase())),
                RECEIVED_AT);
        assertRefused(
                altered(e -> e.put("senderId", e.get("senderId").asString().toUpperCase())), RECEIVED_AT);
        assertRefused(
                altered(e -> {
                    ObjectNode wrap = (ObjectNode) ((ArrayNode) e.get("wraps")).get(0);
                    wrap.put("recipientId", wrap.get("recipientId").asString().toUpperCase());
                }),
                RECEIVED_AT);
    }

    @Test
    @DisplayName(
            "MSG-21 : bornes acceptées : 50 encapsulations et un chiffré de 16 octets ; 51 encapsulations refusées")
    void msg21AcceptedBounds() {
        JsonNode fifty = altered(e -> {
            ArrayNode wraps = e.putArray("wraps");
            for (int i = 0; i < 50; i++) {
                wraps.add(wrapFor(UUID.randomUUID()));
            }
        });
        assertThat(EnvelopeReader.read(fifty, RECEIVED_AT).wraps()).hasSize(50);
        assertThat(EnvelopeReader.read(altered(e -> e.put("ciphertext", "AAAAAAAAAAAAAAAAAAAAAA")), RECEIVED_AT))
                .isNotNull();
        assertRefused(
                altered(e -> {
                    ArrayNode wraps = e.putArray("wraps");
                    for (int i = 0; i < 51; i++) {
                        wraps.add(wrapFor(UUID.randomUUID()));
                    }
                }),
                RECEIVED_AT);
    }

    private static ObjectNode wrapFor(UUID recipient) {
        ObjectNode wrap = ((ObjectNode) ENVELOPE.get("wraps").get(0)).deepCopy();
        wrap.put("recipientId", recipient.toString());
        return wrap;
    }

    @Test
    @DisplayName("MSG-50 : une enveloppe X-Wing est lue, encapsulations de 1 120 octets")
    void msg50XWingEnvelopeIsRead() {
        JsonNode message = ProtocolVectors.xwing().value("message");
        Instant receivedAt = Instant.ofEpochMilli(
                Long.parseLong(message.get("serverReceivedAt").asString()));

        VisibleEnvelope envelope = EnvelopeReader.read(message.get("envelope"), receivedAt);

        assertThat(envelope.wraps()).allSatisfy(wrap -> assertThat(wrap.enc()).hasSize(1120));
    }

    static Stream<JsonNode> xwingForgeries() {
        return ProtocolVectors.xwing().cases("forgeries");
    }

    @ParameterizedTest(name = "{0}")
    @MethodSource("xwingForgeries")
    @DisplayName(
            "MSG-50 : une enveloppe dont un enc n'a pas la taille de sa suite est refusée ; le reste, seul le client le voit")
    void msg50EncSizeFollowsTheSuite(JsonNode forgery) {
        Instant receivedAt = Instant.ofEpochMilli(Long.parseLong(
                ProtocolVectors.xwing().value("message").get("serverReceivedAt").asString()));
        if ("integrity_failed".equals(forgery.get("status").asString())) {
            assertRefused(forgery.get("envelope"), receivedAt);
        } else {
            assertThat(EnvelopeReader.read(forgery.get("envelope"), receivedAt)).isNotNull();
        }
    }

    static Stream<JsonNode> xwingSignedForgeries() {
        return ProtocolVectors.xwing().cases("signedForgeries");
    }

    @ParameterizedTest(name = "{0}")
    @MethodSource("xwingSignedForgeries")
    @DisplayName(
            "MSG-50 : une suite signée différente de l'enveloppe ne se voit pas du serveur, qui ne lit pas SignedPayload")
    void msg50SignedSuiteIsLeftToTheClient(JsonNode forgery) {
        Instant receivedAt = Instant.ofEpochMilli(Long.parseLong(
                ProtocolVectors.xwing().value("message").get("serverReceivedAt").asString()));

        VisibleEnvelope envelope = EnvelopeReader.read(forgery.get("envelope"), receivedAt);

        assertThat(envelope.suite()).isEqualTo(MessageSuite.XWING);
    }
}

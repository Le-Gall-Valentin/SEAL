package fr.vlegall.seal.pki.domain.model;

import static fr.vlegall.seal.support.ProtocolVectors.bytes;
import static fr.vlegall.seal.support.ProtocolVectors.instant;
import static fr.vlegall.seal.support.ProtocolVectors.u64;
import static fr.vlegall.seal.support.ProtocolVectors.uuid;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import fr.vlegall.seal.crypto.Ed25519;
import fr.vlegall.seal.support.ProtocolVectors;
import java.time.Instant;
import java.util.UUID;
import java.util.stream.Stream;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.DynamicTest;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestFactory;
import tools.jackson.databind.JsonNode;

/** NR-03 : jeton d'horodatage signé par l'Autorité (CDC 9, PROTOCOL.md section 8, ADR 0049). */
@DisplayName("NR-03 : jeton d'horodatage")
class TimestampTokenTest {

    private static final ProtocolVectors VECTORS = ProtocolVectors.nonRepudiation();

    static TimestampToken token(JsonNode fields) {
        return new TimestampToken(
                uuid(fields, "messageId"),
                uuid(fields, "conversationId"),
                uuid(fields, "senderId"),
                bytes(fields, "envelopeHash"),
                instant(fields, "serverReceivedAt"),
                u64(fields, "serverSeq"));
    }

    @TestFactory
    @DisplayName("NR-03 : un jeton des vecteurs est encodé à l'octet près, et la signature de la CA le vérifie")
    Stream<DynamicTest> nr03TokensMatchTheVectors() {
        byte[] authority = VECTORS.publicKey("ca");
        return VECTORS.cases("timestampTokens")
                .map(vector -> DynamicTest.dynamicTest(vector.get("name").asString(), () -> {
                    byte[] encoded = token(vector.get("fields")).encode();
                    assertThat(encoded).isEqualTo(bytes(vector, "encoded"));
                    assertThat(Ed25519.verify(authority, encoded, bytes(vector, "signature")))
                            .isTrue();
                }));
    }

    @TestFactory
    @DisplayName("QA-04 : une falsification de jeton est refusée")
    Stream<DynamicTest> qa04TokenForgeriesAreRejected() {
        return VECTORS.forgeries("timestampToken")
                .map(forgery -> DynamicTest.dynamicTest(
                        forgery.get("name").asString(),
                        () -> assertThat(Ed25519.verify(
                                        VECTORS.publicKey(
                                                forgery.get("verifier").asString()),
                                        token(forgery.get("fields")).encode(),
                                        bytes(forgery, "signature")))
                                .isFalse()));
    }

    @Test
    @DisplayName(
            "NR-03 : un jeton refuse une empreinte qui n'a pas 32 octets, une date hors milliseconde ou un serverSeq nul")
    void nr03TokenRejectsMalformedFields() {
        UUID id = UUID.randomUUID();
        Instant at = Instant.parse("2026-12-02T10:00:00.123Z");
        assertThatThrownBy(() -> new TimestampToken(id, id, id, new byte[31], at, 1))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> new TimestampToken(id, id, id, new byte[32], at.plusNanos(1), 1))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> new TimestampToken(id, id, id, new byte[32], at, 0))
                .isInstanceOf(IllegalArgumentException.class);
    }
}

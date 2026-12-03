package fr.vlegall.seal.messaging.domain.model;

import static fr.vlegall.seal.support.ProtocolVectors.bytes;
import static fr.vlegall.seal.support.ProtocolVectors.instant;
import static fr.vlegall.seal.support.ProtocolVectors.uuid;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import fr.vlegall.seal.crypto.Ed25519;
import fr.vlegall.seal.support.ProtocolVectors;
import java.time.Instant;
import java.util.Arrays;
import java.util.UUID;
import java.util.stream.Stream;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.DynamicTest;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestFactory;
import tools.jackson.databind.JsonNode;

/** NR-04 : accusé signé par le destinataire (CDC 9, PROTOCOL.md section 10, ADR 0049). */
@DisplayName("NR-04 : accusé signé")
class ReceiptTest {

    private static final ProtocolVectors VECTORS = ProtocolVectors.nonRepudiation();

    static Receipt receipt(JsonNode fields) {
        return new Receipt(
                ReceiptKind.fromCode(fields.get("kind").intValue()),
                uuid(fields, "messageId"),
                uuid(fields, "conversationId"),
                uuid(fields, "recipientId"),
                bytes(fields, "recipientCertSerial"),
                bytes(fields, "payloadHash"),
                instant(fields, "at"));
    }

    @TestFactory
    @DisplayName("NR-04 : un accusé des vecteurs est encodé à l'octet près, et l'IK du destinataire le vérifie")
    Stream<DynamicTest> nr04ReceiptsMatchTheVectors() {
        return VECTORS.cases("receipts")
                .map(vector -> DynamicTest.dynamicTest(vector.get("name").asString(), () -> {
                    byte[] encoded = receipt(vector.get("fields")).encode();
                    assertThat(encoded).isEqualTo(bytes(vector, "encoded"));
                    assertThat(Ed25519.verify(
                                    VECTORS.publicKey(vector.get("signer").asString()),
                                    encoded,
                                    bytes(vector, "signature")))
                            .isTrue();
                }));
    }

    @TestFactory
    @DisplayName("QA-04 : une falsification d'accusé est refusée")
    Stream<DynamicTest> qa04ReceiptForgeriesAreRejected() {
        return VECTORS.forgeries("receipt")
                .map(forgery -> DynamicTest.dynamicTest(
                        forgery.get("name").asString(),
                        () -> assertThat(Ed25519.verify(
                                        VECTORS.publicKey(
                                                forgery.get("verifier").asString()),
                                        receipt(forgery.get("fields")).encode(),
                                        bytes(forgery, "signature")))
                                .isFalse()));
    }

    @Test
    @DisplayName(
            "NR-04 : un accusé refuse un type inconnu, une empreinte qui n'a pas 32 octets ou un numéro de série de 15")
    void nr04ReceiptRejectsMalformedFields() {
        UUID id = UUID.randomUUID();
        Instant at = Instant.parse("2026-12-02T10:00:00.123Z");
        assertThatThrownBy(() -> ReceiptKind.fromCode(3)).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> new Receipt(ReceiptKind.READ, id, id, id, new byte[16], new byte[31], at))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> new Receipt(ReceiptKind.READ, id, id, id, new byte[15], new byte[32], at))
                .isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    @DisplayName("NR-04 : la date d'un accusé est signée en millisecondes ; une précision plus fine est refusée")
    void nr04ReceiptDateIsInMilliseconds() {
        UUID id = UUID.randomUUID();
        Instant finer = Instant.parse("2026-12-02T10:00:00.123456Z");

        assertThatThrownBy(() -> new Receipt(ReceiptKind.READ, id, id, id, new byte[16], new byte[32], finer))
                .isInstanceOf(IllegalArgumentException.class);
    }

    @TestFactory
    @DisplayName("NR-05 : un accusé stocké se relit depuis ses octets, et seule la forme canonique passe")
    Stream<DynamicTest> nr05ReceiptDecodesFromItsBytes() {
        return VECTORS.cases("receipts")
                .map(vector -> DynamicTest.dynamicTest(vector.get("name").asString(), () -> {
                    byte[] encoded = bytes(vector, "encoded");
                    assertThat(Receipt.decode(encoded)).isEqualTo(receipt(vector.get("fields")));
                    byte[] longer = Arrays.copyOf(encoded, encoded.length + 1);
                    assertThatThrownBy(() -> Receipt.decode(longer)).isInstanceOf(IllegalArgumentException.class);
                }));
    }
}

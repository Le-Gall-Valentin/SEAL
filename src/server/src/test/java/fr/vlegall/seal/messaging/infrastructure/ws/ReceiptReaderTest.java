package fr.vlegall.seal.messaging.infrastructure.ws;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.messaging.domain.model.MessageException;
import fr.vlegall.seal.messaging.domain.model.ReceiptKind;
import fr.vlegall.seal.messaging.domain.model.SignedReceipt;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/** NR-04, SEC-01 : la charge de {@code receipt.send} se lit strictement (ADR 0049). */
@DisplayName("NR-04 : lecture de receipt.send")
class ReceiptReaderTest {

    private static final JsonMapper JSON = JsonMapper.builder().build();
    private static final UserId BOB = new UserId(UUID.fromString("0192f7a1-ffff-7000-8000-000000000b0b"));
    private static final String MESSAGE = "01a1b34e-fa60-70d1-92d3-d4d5d6d7d8d9";
    private static final String CONVERSATION = "0192f7a1-ffff-7000-8000-00000000c0c0";
    private static final String SERIAL = "C".repeat(21) + "w";
    private static final String HASH = "d".repeat(42) + "w";
    private static final String SIGNATURE = "A".repeat(86);

    private static String receipt(String kind, String messageId, String at, String extra) {
        return """
                {"kind": %s, "messageId": "%s", "conversationId": "%s", "recipientCertSerial": "%s",
                 "payloadHash": "%s", "at": "%s", "signature": "%s"%s}""".formatted(kind, messageId, CONVERSATION, SERIAL, HASH, at, SIGNATURE, extra);
    }

    private static String valid(String kind) {
        return receipt(kind, MESSAGE, "2026-12-02T10:00:00.123Z", "");
    }

    private static JsonNode payload(String... receipts) {
        return JSON.readTree("{\"receipts\": [" + String.join(",", receipts) + "]}");
    }

    private static void refused(JsonNode payload) {
        assertThatThrownBy(() -> ReceiptReader.read(BOB, payload)).isInstanceOf(MessageException.Invalid.class);
    }

    @Test
    @DisplayName("NR-04 : un lot bien formé se lit, le destinataire étant le compte de la session")
    void nr04ReadsAWellFormedBatch() {
        List<SignedReceipt> read = ReceiptReader.read(BOB, payload(valid("1"), valid("2")));

        assertThat(read).hasSize(2);
        assertThat(read.get(0).receipt().kind()).isEqualTo(ReceiptKind.DELIVERED);
        assertThat(read.get(1).receipt().kind()).isEqualTo(ReceiptKind.READ);
        assertThat(read.get(0).receipt().recipientId()).isEqualTo(BOB.value());
        assertThat(read.get(0).receipt().at()).isEqualTo(Instant.parse("2026-12-02T10:00:00.123Z"));
        assertThat(read.get(0).signature()).hasSize(64);
    }

    @Test
    @DisplayName("SEC-01 : une charge sans tableau, avec un champ en trop ou sans « receipts » est refusée")
    void sec01PayloadShapeIsStrict() {
        refused(JSON.readTree("{\"receipts\": {}}"));
        refused(JSON.readTree("{}"));
        refused(JSON.readTree("{\"receipts\": [], \"recipientId\": \"" + MESSAGE + "\"}"));
        refused(JSON.readTree("[]"));
    }

    @Test
    @DisplayName("SEC-01 : un accusé avec un champ en trop, absent ou qui n'est pas un objet est refusé")
    void sec01ReceiptFieldsAreExact() {
        refused(payload(receipt("1", MESSAGE, "2026-12-02T10:00:00Z", ", \"recipientId\": \"" + MESSAGE + "\"")));
        refused(payload("{\"kind\": 1}"));
        refused(payload("\"accusé\""));
    }

    @ParameterizedTest
    @ValueSource(strings = {"0", "3", "\"2\"", "2.0", "true", "4294967298"})
    @DisplayName("NR-04 : un type hors de 1 (DELIVERED) et 2 (READ) est refusé")
    void nr04KindIsOneOrTwo(String kind) {
        refused(payload(valid(kind)));
    }

    @Test
    @DisplayName("SEC-01 : un UUID en majuscules, une date mal formée ou plus fine que la milliseconde est refusé")
    void sec01FormatsAreStrict() {
        refused(payload(receipt("1", MESSAGE.toUpperCase(), "2026-12-02T10:00:00Z", "")));
        refused(payload(receipt("1", MESSAGE, "2026-12-02 10:00:00", "")));
        refused(payload(receipt("1", MESSAGE, "2026-12-02T10:00:00.123456Z", "")));
    }

    @Test
    @DisplayName("SEC-01 : des octets hors de base64url, ou une empreinte qui n'a pas 32 octets, sont refusés")
    void sec01BytesAreStrict() {
        refused(payload(valid("1").replace(SIGNATURE, "+".repeat(86))));
        refused(payload(valid("1").replace(HASH, "d".repeat(44))));
    }
}

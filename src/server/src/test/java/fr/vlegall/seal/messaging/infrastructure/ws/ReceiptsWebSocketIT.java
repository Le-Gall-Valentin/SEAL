package fr.vlegall.seal.messaging.infrastructure.ws;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import fr.vlegall.seal.crypto.Ed25519;
import fr.vlegall.seal.messaging.domain.model.Receipt;
import fr.vlegall.seal.messaging.domain.model.ReceiptKind;
import fr.vlegall.seal.support.AuthClient;
import fr.vlegall.seal.support.RecordingMailSender;
import fr.vlegall.seal.support.SealServerTest;
import fr.vlegall.seal.support.TestAccount;
import fr.vlegall.seal.support.TestMessages;
import fr.vlegall.seal.support.TestRelations;
import fr.vlegall.seal.support.TestWebSocketClient;
import java.nio.charset.StandardCharsets;
import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Base64;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.MockMvc;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ArrayNode;
import tools.jackson.databind.node.ObjectNode;

/** NR-04, NR-05, AUTH-52, QA-05 : accusés signés sur de vraies connexions WebSocket, puis par l'API (ADR 0049). */
@SealServerTest
class ReceiptsWebSocketIT {

    private static final Duration WAIT = Duration.ofSeconds(5);
    private static final JsonMapper JSON = JsonMapper.builder().build();
    private static final Base64.Encoder BASE64URL = Base64.getUrlEncoder().withoutPadding();
    private static final byte[] PAYLOAD_HASH = new byte[32];

    @LocalServerPort
    private int port;

    @Autowired
    private MockMvc mvc;

    @Autowired
    private RecordingMailSender mail;

    @Autowired
    private JdbcClient jdbc;

    private record Member(TestAccount account, Ed25519.GeneratedKey ik, byte[] serial, byte[] ekId) {}

    private Member member(String prefix) throws Exception {
        TestAccount account = TestAccount.fresh(mvc, mail, prefix);
        Ed25519.GeneratedKey ik = Ed25519.generate();
        byte[] serial = TestMessages.certify(jdbc, account.id, ik.publicKey());
        return new Member(account, ik, serial, TestMessages.subkey(jdbc, account.id, serial));
    }

    private TestWebSocketClient.Connection connect(Member member) throws Exception {
        return new TestWebSocketClient(port).connect(member.account().session, TestWebSocketClient.ORIGIN);
    }

    private static JsonNode await(TestWebSocketClient.Connection connection, String type, String id) throws Exception {
        List<String> seen = new ArrayList<>();
        while (true) {
            String text = connection.next(WAIT);
            assertThat(text)
                    .as("trame " + type + " attendue ; reçues : " + seen)
                    .isNotNull();
            JsonNode frame = JSON.readTree(text);
            seen.add(frame.get("type").asString());
            if (frame.get("type").asString().equals(type)
                    && (id == null || frame.get("id").asString().equals(id))) {
                return frame;
            }
        }
    }

    /** Alice écrit à Bob dans un groupe ; rend l'enveloppe acceptée. */
    private ObjectNode posted(Member alice, Member bob, UUID group) throws Exception {
        ObjectNode envelope = TestMessages.envelope(
                TestMessages.messageIdAt(Instant.now()),
                group,
                alice.account().id,
                alice.serial(),
                Map.of(alice.account().id, alice.ekId(), bob.account().id, bob.ekId()));
        ObjectNode frame = JSON.createObjectNode();
        frame.put("type", "msg.send");
        frame.put("id", "m-1");
        frame.putObject("payload").put("senderSeq", 1).set("envelope", envelope);
        TestWebSocketClient.Connection sends = connect(alice);
        sends.send(frame.toString());
        await(sends, "msg.ack", "m-1");
        return envelope;
    }

    private static ObjectNode receipt(Member signer, ReceiptKind kind, JsonNode envelope, Instant at) {
        UUID message = UUID.fromString(envelope.get("messageId").asString());
        UUID conversation = UUID.fromString(envelope.get("conversationId").asString());
        Receipt receipt =
                new Receipt(kind, message, conversation, signer.account().id, signer.serial(), PAYLOAD_HASH, at);
        ObjectNode node = JSON.createObjectNode();
        node.put("kind", kind.code());
        node.put("messageId", message.toString());
        node.put("conversationId", conversation.toString());
        node.put("recipientCertSerial", BASE64URL.encodeToString(signer.serial()));
        node.put("payloadHash", BASE64URL.encodeToString(PAYLOAD_HASH));
        node.put("at", at.toString());
        node.put("signature", BASE64URL.encodeToString(Ed25519.sign(signer.ik().privateKey(), receipt.encode())));
        return node;
    }

    private static String send(String id, ObjectNode... receipts) {
        ObjectNode frame = JSON.createObjectNode();
        frame.put("type", "receipt.send");
        frame.put("id", id);
        ArrayNode list = frame.putObject("payload").putArray("receipts");
        for (ObjectNode receipt : receipts) {
            list.add(receipt);
        }
        return frame.toString();
    }

    private static Instant now() {
        return Instant.now().truncatedTo(ChronoUnit.MILLIS);
    }

    @Test
    @DisplayName("NR-05 : un lot DELIVERED et READ de Bob est accusé, relayé à Alice et rendu par l'API à elle seule")
    void nr05ReceiptsAreStoredRelayedAndReadByTheSenderOnly() throws Exception {
        Member alice = member("rca");
        Member bob = member("rcb");
        Member mallory = member("rcm");
        UUID group = TestRelations.group(jdbc, alice.account().id, bob.account().id);
        TestWebSocketClient.Connection aliceWatches = connect(alice);
        ObjectNode envelope = posted(alice, bob, group);
        TestWebSocketClient.Connection bobReads = connect(bob);
        Instant at = now();

        bobReads.send(send(
                "r-1",
                receipt(bob, ReceiptKind.DELIVERED, envelope, at),
                receipt(bob, ReceiptKind.READ, envelope, at)));

        await(bobReads, "ack", "r-1");
        JsonNode relayed =
                await(aliceWatches, "receipt.new", null).get("payload").get("receipts");
        assertThat(relayed).hasSize(2);
        assertThat(relayed.get(0).get("recipientId").asString())
                .isEqualTo(bob.account().id.toString());
        assertThat(relayed.get(0).get("at").asString()).isEqualTo(at.toString());
        String path = "/api/v1/messages/" + envelope.get("messageId").asString() + "/receipts";
        JsonNode items = AuthClient.body(mvc.perform(alice.account().safe(get(path)))
                        .andExpect(status().isOk())
                        .andReturn())
                .get("items");
        assertThat(items).isEqualTo(relayed);
        mvc.perform(bob.account().safe(get(path)))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("NOT_FOUND"));
        mvc.perform(mallory.account().safe(get(path)))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("NOT_FOUND"));
        mvc.perform(get(path).secure(true))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("UNAUTHENTICATED"));
    }

    @Test
    @DisplayName("CNV-07, ADR 0056 (décisions 9 et 24) : un ancien membre ne peut plus accuser un message d'avant son"
            + " départ ; NOT_FOUND, rien de stocké ni de relayé")
    void cnv07FormerMemberCannotSendReceipts() throws Exception {
        Member alice = member("rla");
        Member bob = member("rlb");
        UUID group = TestRelations.group(jdbc, alice.account().id, bob.account().id);
        TestWebSocketClient.Connection aliceWatches = connect(alice);
        ObjectNode envelope = posted(alice, bob, group);
        TestRelations.leave(jdbc, group, bob.account().id);
        TestWebSocketClient.Connection bobSends = connect(bob);
        Instant at = now();

        bobSends.send(send(
                "l-1",
                receipt(bob, ReceiptKind.DELIVERED, envelope, at),
                receipt(bob, ReceiptKind.READ, envelope, at)));

        assertThat(await(bobSends, "error", "l-1").get("payload").get("code").asString())
                .isEqualTo("NOT_FOUND");
        assertThat(jdbc.sql("SELECT count(*) FROM receipts WHERE recipient_id = :bob")
                        .param("bob", bob.account().id)
                        .query(Long.class)
                        .single())
                .isZero();
        for (String frame = aliceWatches.next(Duration.ofMillis(500));
                frame != null;
                frame = aliceWatches.next(Duration.ofMillis(500))) {
            assertThat(JSON.readTree(frame).get("type").asString()).isNotEqualTo("receipt.new");
        }
    }

    @Test
    @DisplayName("NR-05, 16.1 : un accusé signé par une autre clé reçoit INVALID_SIGNATURE ; Mallory, NOT_FOUND")
    void nr05ForgedOrForeignReceiptIsRefused() throws Exception {
        Member alice = member("rfa");
        Member bob = member("rfb");
        Member mallory = member("rfm");
        UUID group = TestRelations.group(jdbc, alice.account().id, bob.account().id);
        ObjectNode envelope = posted(alice, bob, group);
        ObjectNode forged = receipt(bob, ReceiptKind.DELIVERED, envelope, now());
        forged.put(
                "signature",
                receipt(mallory, ReceiptKind.DELIVERED, envelope, now())
                        .get("signature")
                        .asString());
        TestWebSocketClient.Connection bobSends = connect(bob);
        TestWebSocketClient.Connection mallorySends = connect(mallory);

        bobSends.send(send("f-1", forged));
        mallorySends.send(send("f-2", receipt(mallory, ReceiptKind.READ, envelope, now())));

        assertThat(await(bobSends, "error", "f-1").get("payload").get("code").asString())
                .isEqualTo("INVALID_SIGNATURE");
        assertThat(await(mallorySends, "error", "f-2")
                        .get("payload")
                        .get("code")
                        .asString())
                .isEqualTo("NOT_FOUND");
        assertThat(jdbc.sql("SELECT count(*) FROM receipts WHERE message_id = ?")
                        .param(UUID.fromString(envelope.get("messageId").asString()))
                        .query(Long.class)
                        .single())
                .isZero();
    }

    @Test
    @DisplayName("AUTH-52, ADR 0049 (décision 9) : receipt.send ne prolonge jamais la session")
    void auth52ReceiptsNeverExtendTheSession() throws Exception {
        Member alice = member("rsa");
        Member bob = member("rsb");
        UUID group = TestRelations.group(jdbc, alice.account().id, bob.account().id);
        ObjectNode envelope = posted(alice, bob, group);
        TestWebSocketClient.Connection bobSends = connect(bob);
        String session =
                new String(Base64.getDecoder().decode(bob.account().session.getValue()), StandardCharsets.UTF_8);
        long aged = jdbc.sql("SELECT last_access_time FROM spring_session WHERE session_id = ?")
                        .param(session)
                        .query(Long.class)
                        .single()
                - Duration.ofMinutes(2).toMillis();
        jdbc.sql("UPDATE spring_session SET last_access_time = ? WHERE session_id = ?")
                .param(aged)
                .param(session)
                .update();

        bobSends.send(send("s-1", receipt(bob, ReceiptKind.DELIVERED, envelope, now())));
        await(bobSends, "ack", "s-1");

        assertThat(jdbc.sql("SELECT last_access_time FROM spring_session WHERE session_id = ?")
                        .param(session)
                        .query(Long.class)
                        .single())
                .isEqualTo(aged);
    }

    private String errorCode(TestWebSocketClient.Connection connection, String id) throws Exception {
        return await(connection, "error", id).get("payload").get("code").asString();
    }

    private long stored(JsonNode envelope) {
        return jdbc.sql("SELECT count(*) FROM receipts WHERE message_id = ?")
                .param(UUID.fromString(envelope.get("messageId").asString()))
                .query(Long.class)
                .single();
    }

    @Test
    @DisplayName("NR-05 : un accusé reçu deux fois est accusé deux fois, mais stocké une seule")
    void nr05DuplicateReceiptIsStoredOnce() throws Exception {
        Member alice = member("rda");
        Member bob = member("rdb");
        UUID group = TestRelations.group(jdbc, alice.account().id, bob.account().id);
        ObjectNode envelope = posted(alice, bob, group);
        TestWebSocketClient.Connection bobSends = connect(bob);
        ObjectNode delivered = receipt(bob, ReceiptKind.DELIVERED, envelope, now());

        bobSends.send(send("d-1", delivered));
        await(bobSends, "ack", "d-1");
        bobSends.send(send("d-2", delivered));
        await(bobSends, "ack", "d-2");

        assertThat(stored(envelope)).isEqualTo(1);
    }

    @Test
    @DisplayName("NR-05, ACC-06 : certificat révoqué, CERTIFICATE_REVOKED ; READ sans accusés de lecture, FORBIDDEN")
    void nr05RevokedCertificateAndSilentReaderAreRefused() throws Exception {
        Member alice = member("rva");
        Member bob = member("rvb");
        Member carol = member("rvc");
        UUID group = TestRelations.group(jdbc, alice.account().id, bob.account().id, carol.account().id);
        ObjectNode envelope = TestMessages.envelope(
                TestMessages.messageIdAt(Instant.now()),
                group,
                alice.account().id,
                alice.serial(),
                Map.of(
                        alice.account().id, alice.ekId(),
                        bob.account().id, bob.ekId(),
                        carol.account().id, carol.ekId()));
        ObjectNode frame = JSON.createObjectNode();
        frame.put("type", "msg.send");
        frame.put("id", "m-1");
        frame.putObject("payload").put("senderSeq", 1).set("envelope", envelope);
        TestWebSocketClient.Connection aliceSends = connect(alice);
        aliceSends.send(frame.toString());
        await(aliceSends, "msg.ack", "m-1");
        jdbc.sql("UPDATE identity_certificates SET revoked_at = now(), revocation_reason = 4 WHERE serial = ?")
                .param(bob.serial())
                .update();
        jdbc.sql("INSERT INTO user_settings (user_id, read_receipts) VALUES (?, false)"
                        + " ON CONFLICT (user_id) DO UPDATE SET read_receipts = false")
                .param(carol.account().id)
                .update();
        TestWebSocketClient.Connection bobSends = connect(bob);
        TestWebSocketClient.Connection carolSends = connect(carol);

        bobSends.send(send("v-1", receipt(bob, ReceiptKind.DELIVERED, envelope, now())));
        carolSends.send(send("v-2", receipt(carol, ReceiptKind.READ, envelope, now())));

        assertThat(errorCode(bobSends, "v-1")).isEqualTo("CERTIFICATE_REVOKED");
        assertThat(errorCode(carolSends, "v-2")).isEqualTo("FORBIDDEN");
        carolSends.send(send("v-3", receipt(carol, ReceiptKind.DELIVERED, envelope, now())));
        await(carolSends, "ack", "v-3");
        assertThat(stored(envelope)).isEqualTo(1);
    }

    @Test
    @DisplayName("NR-04, ADR 0049 (décision 19) : un accusé daté avant l'arrivée du message reçoit VALIDATION_FAILED")
    void nr04ReceiptBeforeTheMessageIsRefused() throws Exception {
        Member alice = member("rba");
        Member bob = member("rbb");
        UUID group = TestRelations.group(jdbc, alice.account().id, bob.account().id);
        ObjectNode envelope = posted(alice, bob, group);
        Instant received = jdbc.sql("SELECT server_received_at FROM messages WHERE id = ?")
                .param(UUID.fromString(envelope.get("messageId").asString()))
                .query(Timestamp.class)
                .single()
                .toInstant()
                .truncatedTo(ChronoUnit.MILLIS);
        TestWebSocketClient.Connection bobSends = connect(bob);

        bobSends.send(send("b-1", receipt(bob, ReceiptKind.READ, envelope, received.minusSeconds(60))));

        assertThat(errorCode(bobSends, "b-1")).isEqualTo("VALIDATION_FAILED");
        assertThat(stored(envelope)).isZero();
    }

    @Test
    @DisplayName("QA-05 : les accusés d'un identifiant qui n'est pas un UUID donnent 400 VALIDATION_FAILED")
    void qa05ReceiptsOfAMalformedIdAreRefused() throws Exception {
        Member alice = member("rua");

        mvc.perform(alice.account().safe(get("/api/v1/messages/pas-un-uuid/receipts")))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"));
    }
}

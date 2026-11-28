package fr.vlegall.seal.conversations.infrastructure.ws;

import static org.assertj.core.api.Assertions.assertThat;

import fr.vlegall.seal.support.RecordingMailSender;
import fr.vlegall.seal.support.SealServerTest;
import fr.vlegall.seal.support.TestAccount;
import fr.vlegall.seal.support.TestMessages;
import fr.vlegall.seal.support.TestRelations;
import fr.vlegall.seal.support.TestWebSocketClient;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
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
import tools.jackson.databind.node.ObjectNode;

/** MSG-26, MSG-27, TRN-14, 16.1 : la trame msg.send sur de vraies connexions WebSocket. */
@SealServerTest
class MessagesWebSocketIT {

    private static final Duration WAIT = Duration.ofSeconds(5);
    private static final JsonMapper JSON = JsonMapper.builder().build();

    @LocalServerPort
    private int port;

    @Autowired
    private MockMvc mvc;

    @Autowired
    private RecordingMailSender mail;

    @Autowired
    private JdbcClient jdbc;

    private record Member(TestAccount account, byte[] serial, byte[] ekId) {}

    private Member member(String prefix) throws Exception {
        TestAccount account = TestAccount.fresh(mvc, mail, prefix);
        byte[] serial = TestMessages.certify(jdbc, account.id);
        return new Member(account, serial, TestMessages.subkey(jdbc, account.id, serial));
    }

    private TestWebSocketClient.Connection connect(Member member) throws Exception {
        return new TestWebSocketClient(port).connect(member.account().session, TestWebSocketClient.ORIGIN);
    }

    private static ObjectNode envelope(UUID conversation, Member sender, List<Member> recipients) {
        Map<UUID, byte[]> wraps = new java.util.HashMap<>();
        recipients.forEach(recipient -> wraps.put(recipient.account().id, recipient.ekId()));
        return TestMessages.envelope(
                TestMessages.messageIdAt(Instant.now()), conversation, sender.account().id, sender.serial(), wraps);
    }

    private static String send(String id, JsonNode envelope, long senderSeq) {
        ObjectNode frame = JSON.createObjectNode();
        frame.put("type", "msg.send");
        frame.put("id", id);
        ObjectNode payload = frame.putObject("payload");
        payload.set("envelope", envelope);
        payload.put("senderSeq", senderSeq);
        return frame.toString();
    }

    /** Les trames reçues jusqu'à en trouver une de ce type et de cet id (id nul : n'importe lequel). */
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

    @Test
    @DisplayName(
            "MSG-27, TRN-14 : msg.ack au même id ; msg.new aux connexions du destinataire et à l'autre de l'émetteur")
    void msg27AckAndRelay() throws Exception {
        Member alice = member("wsa");
        Member bob = member("wsb");
        UUID group = TestRelations.group(jdbc, alice.account().id, bob.account().id);
        TestWebSocketClient.Connection aliceSends = connect(alice);
        TestWebSocketClient.Connection aliceElsewhere = connect(alice);
        TestWebSocketClient.Connection bobFirst = connect(bob);
        TestWebSocketClient.Connection bobSecond = connect(bob);
        ObjectNode envelope = envelope(group, alice, List.of(alice, bob));

        aliceSends.send(send("m-1", envelope, 1));

        JsonNode ack = await(aliceSends, "msg.ack", "m-1");
        assertThat(ack.get("payload").get("messageId").asString())
                .isEqualTo(envelope.get("messageId").asString());
        assertThat(ack.get("payload").get("serverSeq").asLong()).isEqualTo(1);
        assertThat(ack.get("payload").get("serverReceivedAt").isString()).isTrue();
        for (TestWebSocketClient.Connection receiver : List.of(aliceElsewhere, bobFirst, bobSecond)) {
            JsonNode relayed = await(receiver, "msg.new", null).get("payload");
            assertThat(relayed.get("conversationId").asString()).isEqualTo(group.toString());
            assertThat(relayed.get("serverSeq").asLong()).isEqualTo(1);
            assertThat(relayed.get("envelope").get("messageId").asString())
                    .isEqualTo(envelope.get("messageId").asString());
        }
    }

    @Test
    @DisplayName("16.1 Rejeu, IDOR : une enveloppe renvoyée reçoit DUPLICATE_MESSAGE ; un non-membre NOT_FOUND")
    void replayAndIdor() throws Exception {
        Member alice = member("wsra");
        Member bob = member("wsrb");
        Member mallory = member("wsrm");
        UUID group = TestRelations.group(jdbc, alice.account().id, bob.account().id);
        TestWebSocketClient.Connection connection = connect(alice);
        ObjectNode envelope = envelope(group, alice, List.of(alice, bob));
        connection.send(send("r-1", envelope, 1));
        await(connection, "msg.ack", "r-1");

        connection.send(send("r-2", envelope, 2));
        assertThat(await(connection, "error", "r-2").get("payload").get("code").asString())
                .isEqualTo("DUPLICATE_MESSAGE");
        TestWebSocketClient.Connection intruder = connect(mallory);
        intruder.send(send("i-1", envelope(group, mallory, List.of(alice, bob, mallory)), 1));
        assertThat(await(intruder, "error", "i-1").get("payload").get("code").asString())
                .isEqualTo("NOT_FOUND");
    }

    @Test
    @DisplayName("MSG-26 : le 31e message en 10 s, toutes connexions confondues, reçoit RATE_LIMITED avec retryAfter")
    void msg26ThirtyMessagesPerTenSeconds() throws Exception {
        Member alice = member("wsla");
        Member bob = member("wslb");
        UUID group = TestRelations.group(jdbc, alice.account().id, bob.account().id);
        List<TestWebSocketClient.Connection> connections = List.of(connect(alice), connect(alice));

        for (int i = 1; i <= 30; i++) {
            TestWebSocketClient.Connection connection = connections.get(i % 2);
            connection.send(send("l-" + i, envelope(group, alice, List.of(alice, bob)), i));
            await(connection, "msg.ack", "l-" + i);
        }
        connections.getFirst().send(send("l-31", envelope(group, alice, List.of(alice, bob)), 31));

        JsonNode refused = await(connections.getFirst(), "error", "l-31").get("payload");
        assertThat(refused.get("code").asString()).isEqualTo("RATE_LIMITED");
        assertThat(refused.get("retryAfter").asInt()).isPositive();
    }

    @Test
    @DisplayName("MSG-21, TRN-14 : une clé en double dans l'enveloppe fait refuser la trame entière (1008)")
    void msg21DuplicateKeyClosesTheConnection() throws Exception {
        Member alice = member("wsda");
        Member bob = member("wsdb");
        UUID group = TestRelations.group(jdbc, alice.account().id, bob.account().id);
        TestWebSocketClient.Connection connection = connect(alice);
        String frame = send("d-1", envelope(group, alice, List.of(alice, bob)), 1);
        String doubled = frame.replaceFirst("\"v\":1", "\"v\":1,\"v\":1");

        connection.send(doubled);

        assertThat(connection.closeCode(WAIT)).isEqualTo(1008);
    }
}

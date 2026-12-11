package fr.vlegall.seal.conversations.infrastructure.ws;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import fr.vlegall.seal.support.RecordingMailSender;
import fr.vlegall.seal.support.SealServerTest;
import fr.vlegall.seal.support.TestAccount;
import fr.vlegall.seal.support.TestRelations;
import fr.vlegall.seal.support.TestWebSocketClient;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.ArrayList;
import java.util.Base64;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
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

/** CNV-09, ADR 0056 (décision 7) : la trame {@code typing} sur de vraies connexions WebSocket. */
@SealServerTest
class TypingFrameIT {

    private static final Duration WAIT = Duration.ofSeconds(5);

    /** Assez pour qu'une trame relayée arrive ; une absence s'observe sur cette durée. */
    private static final Duration QUIET = Duration.ofMillis(800);

    private static final JsonMapper JSON = JsonMapper.builder().build();

    @LocalServerPort
    private int port;

    @Autowired
    private MockMvc mvc;

    @Autowired
    private RecordingMailSender mail;

    @Autowired
    private JdbcClient jdbc;

    private TestAccount account(String prefix) throws Exception {
        return TestAccount.fresh(mvc, mail, prefix);
    }

    private TestWebSocketClient.Connection connect(TestAccount account) throws Exception {
        return new TestWebSocketClient(port).connect(account.session, TestWebSocketClient.ORIGIN);
    }

    private static String typing(String id, Map<String, Object> payload) {
        ObjectNode frame = JSON.createObjectNode();
        frame.put("type", "typing");
        frame.put("id", id);
        frame.set("payload", JSON.valueToTree(payload));
        return frame.toString();
    }

    private static String typing(String id, UUID conversation) {
        return typing(id, Map.of("conversationId", conversation.toString()));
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

    /** Les trames {@code typing} reçues pendant {@link #QUIET}. */
    private static List<JsonNode> typingsWithin(TestWebSocketClient.Connection connection) throws Exception {
        List<JsonNode> typings = new ArrayList<>();
        long until = System.nanoTime() + QUIET.toNanos();
        while (System.nanoTime() < until) {
            String text = connection.next(Duration.ofNanos(Math.max(1, until - System.nanoTime())));
            if (text != null && JSON.readTree(text).get("type").asString().equals("typing")) {
                typings.add(JSON.readTree(text).get("payload"));
            }
        }
        return typings;
    }

    @Test
    @DisplayName("CNV-09 : relayée aux autres membres actifs, {conversationId, userId} ; ni à l'auteur ni à un ancien"
            + " membre ; une seconde trame dans les 3 s n'est pas relayée")
    void cnv09RelayedToActiveMembersOnce() throws Exception {
        TestAccount alice = account("tya");
        TestAccount bob = account("tyb");
        TestAccount carol = account("tyc");
        UUID group = TestRelations.group(jdbc, alice.id, bob.id, carol.id);
        TestRelations.leave(jdbc, group, carol.id);
        TestWebSocketClient.Connection alices = connect(alice);
        TestWebSocketClient.Connection bobs = connect(bob);
        TestWebSocketClient.Connection carols = connect(carol);

        alices.send(typing("t-1", group));
        await(alices, "ack", "t-1");
        alices.send(typing("t-2", group));
        await(alices, "ack", "t-2");

        List<JsonNode> received = typingsWithin(bobs);
        assertThat(received).hasSize(1);
        assertThat(received.getFirst().get("conversationId").asString()).isEqualTo(group.toString());
        assertThat(received.getFirst().get("userId").asString()).isEqualTo(alice.id.toString());
        assertThat(Set.copyOf(received.getFirst().propertyNames()))
                .containsExactlyInAnyOrder("conversationId", "userId");
        assertThat(typingsWithin(carols)).isEmpty();
        assertThat(typingsWithin(alices)).isEmpty();
    }

    @Test
    @DisplayName("CNV-09, ACC-06 : préférence coupée, accusée mais jamais relayée")
    void cnv09SilencedTypistIsAckedButNotRelayed() throws Exception {
        TestAccount alice = account("tysa");
        TestAccount bob = account("tysb");
        UUID group = TestRelations.group(jdbc, alice.id, bob.id);
        mvc.perform(alice.unsafe(
                        put("/api/v1/account/privacy"),
                        Map.of("invitationPolicy", "EVERYONE", "readReceipts", true, "typingIndicators", false)))
                .andExpect(status().isOk());
        TestWebSocketClient.Connection alices = connect(alice);
        TestWebSocketClient.Connection bobs = connect(bob);

        alices.send(typing("s-1", group));
        await(alices, "ack", "s-1");

        assertThat(typingsWithin(bobs)).isEmpty();
    }

    @Test
    @DisplayName("CNV-09, FRD-12 : relayée dans une directe entre amis ; sans amitié (blocage, retrait), accusée mais"
            + " jamais relayée")
    void cnv09DirectRelaysOnlyBetweenFriends() throws Exception {
        TestAccount alice = account("tyda");
        TestAccount bob = account("tydb");
        TestRelations.befriend(jdbc, alice.id, bob.id);
        UUID direct = TestRelations.direct(jdbc, alice.id, bob.id);
        TestWebSocketClient.Connection alices = connect(alice);
        TestWebSocketClient.Connection bobs = connect(bob);

        alices.send(typing("d-1", direct));
        await(alices, "ack", "d-1");
        assertThat(typingsWithin(bobs))
                .singleElement()
                .satisfies(frame -> assertThat(frame.get("userId").asString()).isEqualTo(alice.id.toString()));

        TestRelations.unfriend(jdbc, alice.id, bob.id);
        bobs.send(typing("d-2", direct));
        await(bobs, "ack", "d-2");
        assertThat(typingsWithin(alices)).isEmpty();
    }

    @Test
    @DisplayName("CNV-09, SEC-01, CNV-06, CNV-07 : champ inconnu ou identifiant mal formé VALIDATION_FAILED ;"
            + " non-membre et ancien membre NOT_FOUND")
    void cnv09RefusedFrames() throws Exception {
        TestAccount alice = account("tyra");
        TestAccount bob = account("tyrb");
        TestAccount mallory = account("tyrm");
        TestAccount carol = account("tyrc");
        UUID group = TestRelations.group(jdbc, alice.id, bob.id, carol.id);
        TestRelations.leave(jdbc, group, carol.id);
        TestWebSocketClient.Connection alices = connect(alice);
        TestWebSocketClient.Connection mallorys = connect(mallory);
        TestWebSocketClient.Connection carols = connect(carol);

        alices.send(typing("r-1", Map.of("conversationId", group.toString(), "extra", 1)));
        alices.send(typing("r-2", Map.of("conversationId", "pas-un-uuid")));
        alices.send(typing("r-3", Map.of()));
        // ADR 0006 : l'identifiant n'a qu'une forme, 8-4-4-4-12 en minuscules ; ni forme courte, ni majuscules, ni
        // nombre.
        alices.send(typing("r-5", Map.of("conversationId", "1-2-3-4-5")));
        alices.send(typing("r-6", Map.of("conversationId", group.toString().toUpperCase(Locale.ROOT))));
        alices.send(typing("r-7", Map.of("conversationId", 5)));
        mallorys.send(typing("r-4", group));
        carols.send(typing("r-8", group));

        for (String id : List.of("r-1", "r-2", "r-3", "r-5", "r-6", "r-7")) {
            assertThat(await(alices, "error", id).get("payload").get("code").asString())
                    .as(id)
                    .isEqualTo("VALIDATION_FAILED");
        }
        assertThat(await(mallorys, "error", "r-4").get("payload").get("code").asString())
                .isEqualTo("NOT_FOUND");
        // CNV-07 : un ancien membre reçoit la même réponse qu'un compte qui n'a jamais été membre.
        assertThat(await(carols, "error", "r-8").get("payload").get("code").asString())
                .isEqualTo("NOT_FOUND");
    }

    @Test
    @DisplayName("AUTH-52, ADR 0056 (décision 7) : typing ne prolonge jamais la session")
    void auth52TypingNeverExtendsTheSession() throws Exception {
        TestAccount alice = account("tyla");
        TestAccount bob = account("tylb");
        UUID group = TestRelations.group(jdbc, alice.id, bob.id);
        TestWebSocketClient.Connection alices = connect(alice);
        String session = new String(Base64.getDecoder().decode(alice.session.getValue()), StandardCharsets.UTF_8);
        long aged = jdbc.sql("SELECT last_access_time FROM spring_session WHERE session_id = ?")
                        .param(session)
                        .query(Long.class)
                        .single()
                - Duration.ofMinutes(2).toMillis();
        jdbc.sql("UPDATE spring_session SET last_access_time = ? WHERE session_id = ?")
                .param(aged)
                .param(session)
                .update();

        alices.send(typing("l-1", group));
        await(alices, "ack", "l-1");

        assertThat(jdbc.sql("SELECT last_access_time FROM spring_session WHERE session_id = ?")
                        .param(session)
                        .query(Long.class)
                        .single())
                .isEqualTo(aged);
    }
}

package fr.vlegall.seal.conversations.infrastructure.web;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import fr.vlegall.seal.common.ErrorCode;
import fr.vlegall.seal.common.SealException;
import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.conversations.application.port.in.SendMessageUseCase;
import fr.vlegall.seal.conversations.domain.model.ConversationId;
import fr.vlegall.seal.conversations.domain.model.OutgoingMessage;
import fr.vlegall.seal.conversations.domain.model.PostedMessage;
import fr.vlegall.seal.messaging.application.port.in.EnvelopeHeader;
import fr.vlegall.seal.messaging.application.port.in.EnvelopeQuery;
import fr.vlegall.seal.support.AuthClient;
import fr.vlegall.seal.support.MutableClock;
import fr.vlegall.seal.support.Race;
import fr.vlegall.seal.support.RecordingMailSender;
import fr.vlegall.seal.support.SealIntegrationTest;
import fr.vlegall.seal.support.TestAccount;
import fr.vlegall.seal.support.TestMessages;
import fr.vlegall.seal.support.TestRelations;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import tools.jackson.databind.JsonNode;

/** MSG-20 à MSG-27, CNV-02, CNV-04 à CNV-06, GRP-05 : envoi, historique, liste et pointeur, de bout en bout. */
@SealIntegrationTest
class MessagesIT {

    @Autowired
    private MockMvc mvc;

    @Autowired
    private RecordingMailSender mail;

    @Autowired
    private MutableClock clock;

    @Autowired
    private JdbcClient jdbc;

    @Autowired
    private EnvelopeQuery envelopes;

    @Autowired
    private SendMessageUseCase sending;

    /** Clés en base de chaque compte : son certificat et une sous-clé vivante. */
    private final Map<UUID, byte[]> serials = new HashMap<>();

    private final Map<UUID, byte[]> ekIds = new HashMap<>();

    @AfterEach
    void reset() {
        mail.reset();
        clock.reset();
    }

    private TestAccount account(String prefix) throws Exception {
        TestAccount account = TestAccount.fresh(mvc, mail, prefix);
        byte[] serial = TestMessages.certify(jdbc, account.id);
        serials.put(account.id, serial);
        ekIds.put(account.id, TestMessages.subkey(jdbc, account.id, serial));
        return account;
    }

    /** L'envoi tel que la trame msg.send le fera : enveloppe lue par messaging, puis orchestrée par conversations. */
    private PostedMessage send(TestAccount sender, UUID conversation, long senderSeq, Set<UUID> recipients) {
        Map<UUID, byte[]> wraps = recipients.stream().collect(Collectors.toMap(id -> id, ekIds::get));
        EnvelopeHeader header = envelopes.read(
                TestMessages.envelope(
                        TestMessages.messageIdAt(clock.instant()),
                        conversation,
                        sender.id,
                        serials.get(sender.id),
                        wraps),
                clock.instant());
        return sending.send(
                new UserId(sender.id),
                new OutgoingMessage(
                        header.messageId(),
                        new ConversationId(header.conversationId()),
                        new UserId(header.senderId()),
                        header.recipientIds().stream().map(UserId::new).collect(Collectors.toSet()),
                        senderSeq,
                        header.json()));
    }

    private static void refused(Runnable send, ErrorCode code) {
        assertThatThrownBy(send::run)
                .isInstanceOf(SealException.class)
                .extracting(e -> ((SealException) e).code())
                .isEqualTo(code);
    }

    private ResultActions history(TestAccount reader, UUID conversation, String query) throws Exception {
        return mvc.perform(reader.safe(get("/api/v1/conversations/" + conversation + "/messages" + query)));
    }

    private JsonNode body(ResultActions result) throws Exception {
        return AuthClient.body(result.andExpect(status().isOk()).andReturn());
    }

    private long lastServerSeq(UUID conversation) {
        return jdbc.sql("SELECT last_server_seq FROM conversations WHERE id = ?")
                .param(conversation)
                .query(Long.class)
                .single();
    }

    @Test
    @DisplayName(
            "MSG-27, CNV-04, CNV-05 : le message s'ajoute à l'historique et à la liste, avec non-lus et lastSenderSeq")
    void msg27MessageReachesHistoryAndList() throws Exception {
        TestAccount alice = account("msga");
        TestAccount bob = account("msgb");
        UUID group = TestRelations.group(jdbc, alice.id, bob.id);

        PostedMessage first = send(alice, group, 1, Set.of(alice.id, bob.id));
        PostedMessage second = send(alice, group, 2, Set.of(alice.id, bob.id));

        assertThat(List.of(first.serverSeq(), second.serverSeq())).containsExactly(1L, 2L);
        JsonNode page = body(history(bob, group, ""));
        assertThat(page.get("items")).hasSize(2);
        assertThat(page.get("items").get(1).get("serverSeq").asLong()).isEqualTo(2);
        assertThat(page.get("items").get(1).get("envelope").get("messageId").asString())
                .isEqualTo(second.messageId().toString());
        assertThat(page.get("items").get(1).get("serverReceivedAt").isString()).isTrue();
        assertThat(page.get("next").isNull()).isTrue();

        JsonNode bobsView = body(mvc.perform(bob.safe(get("/api/v1/conversations/" + group))));
        assertThat(bobsView.get("unreadCount").asLong()).isEqualTo(2);
        assertThat(bobsView.get("lastSenderSeq").isNull()).isTrue();
        assertThat(bobsView.get("lastEnvelope").get("serverSeq").asLong()).isEqualTo(2);
        assertThat(bobsView.get("lastEnvelope").get("envelope").get("senderId").asString())
                .isEqualTo(alice.id.toString());
        JsonNode alicesView = body(mvc.perform(alice.safe(get("/api/v1/conversations"))));
        JsonNode listed = alicesView.get("items").get(0);
        assertThat(listed.get("unreadCount").asLong()).isZero();
        assertThat(listed.get("lastSenderSeq").asLong()).isEqualTo(2);
        assertThat(listed.get("memberships")).hasSize(2);
    }

    @Test
    @DisplayName("MSG-24 : un refus après l'allocation annule tout : last_server_seq inchangé, aucun message")
    void msg24RefusalAfterAllocationLeavesNothing() throws Exception {
        TestAccount alice = account("refa");
        TestAccount bob = account("refb");
        UUID group = TestRelations.group(jdbc, alice.id, bob.id);
        ekIds.put(bob.id, new byte[16]);

        refused(() -> send(alice, group, 1, Set.of(alice.id, bob.id)), ErrorCode.KEY_NOT_FOUND);

        assertThat(lastServerSeq(group)).isZero();
        assertThat(body(history(alice, group, "")).get("items")).isEmpty();
    }

    @Test
    @DisplayName(
            "MSG-25, ADR 0046 (point 3) : un senderSeq rejoué est refusé, même en concurrence ; serverSeq sans trou ni doublon")
    void msg25ReplaysAndConcurrentSends() throws Exception {
        List<TestAccount> members = List.of(account("cona"), account("conb"), account("conc"), account("cond"));
        TestAccount alice = members.getFirst();
        UUID group = TestRelations.group(
                jdbc,
                alice.id,
                members.stream().skip(1).map(member -> member.id).toArray(UUID[]::new));
        Set<UUID> everyone = members.stream().map(member -> member.id).collect(Collectors.toSet());
        send(alice, group, 5, everyone);

        refused(() -> send(alice, group, 5, everyone), ErrorCode.DUPLICATE_MESSAGE);
        List<Long> distinct = Race.run(
                4, index -> send(members.get(index), group, 10, everyone).serverSeq());
        List<Object> sameSeq = Race.run(2, index -> {
            try {
                return send(alice, group, 20, everyone).serverSeq();
            } catch (SealException refused) {
                return refused.code();
            }
        });

        assertThat(distinct).containsExactlyInAnyOrder(2L, 3L, 4L, 5L);
        assertThat(sameSeq).containsExactlyInAnyOrder(6L, ErrorCode.DUPLICATE_MESSAGE);
        assertThat(lastServerSeq(group)).isEqualTo(6);
    }

    @Test
    @DisplayName(
            "GRP-05, ADR 0046 (point 4) : un membre revenu ne lit rien d'avant son retour ; ses deux périodes restent")
    void grp05ReturningMemberReadsFromItsReturn() throws Exception {
        TestAccount alice = account("reta");
        TestAccount bob = account("retb");
        TestAccount carol = account("retc");
        TestRelations.befriend(jdbc, alice.id, carol.id);
        UUID group = TestRelations.group(jdbc, alice.id, bob.id);
        send(alice, group, 1, Set.of(alice.id, bob.id));
        mvc.perform(bob.unsafe(post("/api/v1/conversations/" + group + "/leave"), null))
                .andExpect(status().isNoContent());
        send(alice, group, 2, Set.of(alice.id));
        TestRelations.befriend(jdbc, alice.id, bob.id);
        mvc.perform(alice.unsafe(
                        post("/api/v1/conversations/" + group + "/members"), Map.of("userIds", List.of(bob.id))))
                .andExpect(status().isOk());
        send(alice, group, 3, Set.of(alice.id, bob.id));

        JsonNode page = body(history(bob, group, ""));
        assertThat(page.get("items")).hasSize(1);
        assertThat(page.get("items").get(0).get("serverSeq").asLong()).isEqualTo(3);
        JsonNode view = body(mvc.perform(alice.safe(get("/api/v1/conversations/" + group))));
        List<String> bobsPeriods = view.get("memberships")
                .valueStream()
                .filter(period -> period.get("userId").asString().equals(bob.id.toString()))
                .map(period -> period.get("joinedSeq").asLong() + ":" + period.get("leftSeq"))
                .toList();
        assertThat(bobsPeriods).containsExactlyInAnyOrder("0:1", "2:null");
    }

    @Test
    @DisplayName("CNV-02, FRD-11 : un ancien ami n'envoie plus dans la directe (NOT_FRIENDS) mais la relit")
    void cnv02FormerFriendCannotSendButReads() throws Exception {
        TestAccount alice = account("exa");
        TestAccount bob = account("exb");
        TestRelations.befriend(jdbc, alice.id, bob.id);
        UUID direct = TestRelations.direct(jdbc, alice.id, bob.id);
        send(alice, direct, 1, Set.of(alice.id, bob.id));
        TestRelations.unfriend(jdbc, alice.id, bob.id);

        refused(() -> send(bob, direct, 1, Set.of(alice.id, bob.id)), ErrorCode.NOT_FRIENDS);
        assertThat(body(history(bob, direct, "")).get("items")).hasSize(1);
    }

    @Test
    @DisplayName("MSG-23, MSG-20 : destinataires incomplets RECIPIENTS_MISMATCH ; non-membre NOT_FOUND")
    void msg23RecipientsAndMembership() throws Exception {
        TestAccount alice = account("misa");
        TestAccount bob = account("misb");
        TestAccount mallory = account("mism");
        UUID group = TestRelations.group(jdbc, alice.id, bob.id);

        refused(() -> send(alice, group, 1, Set.of(alice.id)), ErrorCode.RECIPIENTS_MISMATCH);
        refused(() -> send(mallory, group, 1, Set.of(alice.id, bob.id, mallory.id)), ErrorCode.NOT_FOUND);
        assertThat(lastServerSeq(group)).isZero();
    }

    @Test
    @DisplayName("CNV-05 : pages par before et after, curseur next, un seul curseur à la fois")
    void cnv05Cursors() throws Exception {
        TestAccount alice = account("cura");
        TestAccount bob = account("curb");
        UUID group = TestRelations.group(jdbc, alice.id, bob.id);
        for (int i = 1; i <= 5; i++) {
            send(alice, group, i, Set.of(alice.id, bob.id));
        }

        JsonNode latest = body(history(bob, group, "?limit=2"));
        assertThat(latest.get("items").get(0).get("serverSeq").asLong()).isEqualTo(4);
        assertThat(latest.get("next").asLong()).isEqualTo(4);
        assertThat(body(history(bob, group, "?before=4&limit=2")).get("next").asLong())
                .isEqualTo(2);
        JsonNode after = body(history(bob, group, "?after=3"));
        assertThat(after.get("items")).hasSize(2);
        assertThat(after.get("next").isNull()).isTrue();
        history(bob, group, "?before=4&after=1")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"));
        history(bob, group, "?limit=51").andExpect(status().isBadRequest());
        history(bob, group, "?after=-1").andExpect(status().isBadRequest());
    }

    @Test
    @DisplayName(
            "CNV-08 en P0 : le pointeur avance, ne recule jamais, ne dépasse pas lastServerSeq ; les non-lus suivent")
    void cnv08ReadPointer() throws Exception {
        TestAccount alice = account("rpa");
        TestAccount bob = account("rpb");
        UUID group = TestRelations.group(jdbc, alice.id, bob.id);
        for (int i = 1; i <= 3; i++) {
            send(alice, group, i, Set.of(alice.id, bob.id));
        }
        String read = "/api/v1/conversations/" + group + "/read";

        mvc.perform(bob.unsafe(post(read), Map.of("upToServerSeq", 2))).andExpect(status().isNoContent());
        mvc.perform(bob.unsafe(post(read), Map.of("upToServerSeq", 1))).andExpect(status().isNoContent());
        assertThat(body(mvc.perform(bob.safe(get("/api/v1/conversations/" + group))))
                        .get("unreadCount")
                        .asLong())
                .isEqualTo(1);
        mvc.perform(bob.unsafe(post(read), Map.of("upToServerSeq", 99))).andExpect(status().isNoContent());
        assertThat(jdbc.sql("SELECT last_read_seq FROM conversation_members WHERE conversation_id = ? AND user_id = ?")
                        .param(group)
                        .param(bob.id)
                        .query(Long.class)
                        .single())
                .isEqualTo(3);
    }

    @Test
    @DisplayName(
            "QA-05, CNV-06 : historique et pointeur : 401 sans session, 403 sans CSRF, 404 hors membre, 400 champ inconnu")
    void qa05AccessControl() throws Exception {
        TestAccount alice = account("qaa");
        TestAccount bob = account("qab");
        TestAccount mallory = account("qam");
        UUID group = TestRelations.group(jdbc, alice.id, bob.id);
        String messages = "/api/v1/conversations/" + group + "/messages";
        String read = "/api/v1/conversations/" + group + "/read";

        mvc.perform(alice.client.from(get(messages))).andExpect(status().isUnauthorized());
        mvc.perform(alice.client.from(post(read)).cookie(alice.session)).andExpect(status().isForbidden());
        history(mallory, group, "")
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("NOT_FOUND"));
        history(mallory, UUID.randomUUID(), "").andExpect(status().isNotFound());
        mvc.perform(mallory.unsafe(post(read), Map.of("upToServerSeq", 1))).andExpect(status().isNotFound());
        mvc.perform(alice.unsafe(post(read), Map.of("upToServerSeq", 1, "extra", 1)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"));
        mvc.perform(alice.unsafe(post(read), Map.of("upToServerSeq", -1))).andExpect(status().isBadRequest());
    }
}

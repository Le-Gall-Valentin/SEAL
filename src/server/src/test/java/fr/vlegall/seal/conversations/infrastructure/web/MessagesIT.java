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
import fr.vlegall.seal.conversations.domain.model.PostedMessage;
import fr.vlegall.seal.pki.application.port.in.AuthorityQuery;
import fr.vlegall.seal.support.AuthClient;
import fr.vlegall.seal.support.MutableClock;
import fr.vlegall.seal.support.Race;
import fr.vlegall.seal.support.RecordingMailSender;
import fr.vlegall.seal.support.SealIntegrationTest;
import fr.vlegall.seal.support.TestAccount;
import fr.vlegall.seal.support.TestGroups;
import fr.vlegall.seal.support.TestMessages;
import fr.vlegall.seal.support.TestRelations;
import fr.vlegall.seal.support.TestTimestamps;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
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
    private AuthorityQuery authority;

    @Autowired
    private SendMessageUseCase sending;

    private TestGroups groups;

    @BeforeEach
    void signers() {
        groups = new TestGroups(mvc, jdbc, clock);
    }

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
        // Un seul certificat actif par compte : celui de TestGroups, dont l'IK signe aussi les opérations de groupe.
        byte[] serial = groups.signer(account.id).serial();
        serials.put(account.id, serial);
        ekIds.put(account.id, TestMessages.subkey(jdbc, account.id, serial));
        return account;
    }

    /** L'envoi tel que la trame msg.send le fait : l'enveloppe en JSON et le senderSeq. */
    private PostedMessage send(TestAccount sender, UUID conversation, long senderSeq, Set<UUID> recipients) {
        Map<UUID, byte[]> wraps = recipients.stream().collect(Collectors.toMap(id -> id, ekIds::get));
        return sending.send(
                new UserId(sender.id),
                TestMessages.envelope(
                                TestMessages.messageIdAt(clock.instant()),
                                conversation,
                                sender.id,
                                serials.get(sender.id),
                                wraps)
                        .toString(),
                senderSeq);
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
        // NR-03 : chaque élément de l'historique porte le jeton de son message, comme lastEnvelope.
        JsonNode item = page.get("items").get(1);
        TestTimestamps.assertSigned(
                item.get("timestampToken"),
                item.get("envelope"),
                2,
                item.get("serverReceivedAt").asString(),
                authority.authority().publicKey());

        JsonNode bobsView = body(mvc.perform(bob.safe(get("/api/v1/conversations/" + group))));
        assertThat(bobsView.get("unreadCount").asLong()).isEqualTo(2);
        assertThat(bobsView.get("lastSenderSeq").isNull()).isTrue();
        assertThat(bobsView.get("lastEnvelope").get("serverSeq").asLong()).isEqualTo(2);
        assertThat(bobsView.get("lastEnvelope").get("timestampToken")).isEqualTo(item.get("timestampToken"));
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
        groups.journal(group, alice.id, bob.id);
        send(alice, group, 1, Set.of(alice.id, bob.id));
        groups.leave(bob, group).andExpect(status().isNoContent());
        send(alice, group, 2, Set.of(alice.id));
        TestRelations.befriend(jdbc, alice.id, bob.id);
        groups.add(alice, group, List.of(bob.id)).andExpect(status().isOk());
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
        // Tout lu : aucun non-lu, mais le dernier message reste l'aperçu (l'arrivée, pas le pointeur, le borne).
        JsonNode seen = body(mvc.perform(bob.safe(get("/api/v1/conversations/" + group))));
        assertThat(seen.get("unreadCount").asLong()).isZero();
        assertThat(seen.get("lastEnvelope").get("serverSeq").asLong()).isEqualTo(3);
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

        mvc.perform(alice.client.from(get(messages)))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("UNAUTHENTICATED"));
        mvc.perform(alice.client.from(post(read)).cookie(alice.session))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));
        AuthClient restricted = new AuthClient(mvc, mail);
        jakarta.servlet.http.Cookie pending = restricted
                .register(
                        "qa05_restreint" + UUID.randomUUID().toString().substring(0, 6) + "@exemple.ca",
                        "qa05r" + UUID.randomUUID().toString().substring(0, 6))
                .session();
        mvc.perform(restricted.from(get(messages)).cookie(pending))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));
        mvc.perform(restricted.unsafe(post(read), pending, Map.of("upToServerSeq", 1)))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));
        history(mallory, group, "")
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("NOT_FOUND"));
        history(mallory, UUID.randomUUID(), "").andExpect(status().isNotFound());
        mvc.perform(mallory.unsafe(post(read), Map.of("upToServerSeq", 1))).andExpect(status().isNotFound());
        mvc.perform(alice.unsafe(post(read), Map.of("upToServerSeq", 1, "extra", 1)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"));
        mvc.perform(alice.unsafe(post(read), Map.of("upToServerSeq", -1)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"));
        history(alice, group, "?limit=51")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"));
        history(alice, group, "?after=-1")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"));
    }

    private List<String> periodsSeenBy(TestAccount viewer, UUID conversation) throws Exception {
        JsonNode view = body(mvc.perform(viewer.safe(get("/api/v1/conversations/" + conversation))));
        return view.get("memberships")
                .valueStream()
                .map(period -> period.get("userId").asString() + ":"
                        + period.get("joinedSeq").asLong() + ":" + period.get("leftSeq"))
                .toList();
    }

    @Test
    @DisplayName("ADR 0046 (point 7), API-01 : un nouveau venu ne voit pas la période d'un membre parti avant lui")
    void adr0046NewcomerDoesNotSeeMembersGoneBefore() throws Exception {
        TestAccount alice = account("filta");
        TestAccount bob = account("filtb");
        TestAccount carol = account("filtc");
        TestAccount dave = account("filtd");
        TestRelations.befriend(jdbc, alice.id, dave.id);
        UUID group = TestRelations.group(jdbc, alice.id, bob.id, carol.id);
        groups.journal(group, alice.id, bob.id, carol.id);
        send(alice, group, 1, Set.of(alice.id, bob.id, carol.id));
        groups.leave(carol, group).andExpect(status().isNoContent());
        groups.add(alice, group, List.of(dave.id)).andExpect(status().isOk());

        assertThat(periodsSeenBy(dave, group))
                .containsExactlyInAnyOrder(alice.id + ":0:null", bob.id + ":0:null", dave.id + ":1:null");
        assertThat(periodsSeenBy(alice, group)).contains(carol.id + ":0:1");
    }

    @Test
    @DisplayName("ADR 0046 (point 4) : un retour sans message depuis le départ rouvre la même période ; l'envoi suit")
    void adr0046ReturnWithoutMessageReopensThePeriod() throws Exception {
        TestAccount alice = account("roua");
        TestAccount bob = account("roub");
        TestRelations.befriend(jdbc, alice.id, bob.id);
        UUID group = TestRelations.group(jdbc, alice.id, bob.id);
        groups.journal(group, alice.id, bob.id);
        groups.leave(bob, group).andExpect(status().isNoContent());
        groups.add(alice, group, List.of(bob.id)).andExpect(status().isOk());

        assertThat(periodsSeenBy(alice, group)).containsExactlyInAnyOrder(alice.id + ":0:null", bob.id + ":0:null");
        assertThat(send(alice, group, 1, Set.of(alice.id, bob.id)).serverSeq()).isEqualTo(1);
    }

    @Test
    @DisplayName(
            "MSG-24 : certificat révoqué de l'émetteur CERTIFICATE_REVOKED, certificat d'un autre KEY_NOT_FOUND ; rien d'alloué")
    void msg24SenderCertificateEndToEnd() throws Exception {
        TestAccount alice = account("cerra");
        TestAccount bob = account("cerrb");
        UUID group = TestRelations.group(jdbc, alice.id, bob.id);
        byte[] alicesSerial = serials.get(alice.id);
        serials.put(alice.id, serials.get(bob.id));
        refused(() -> send(alice, group, 1, Set.of(alice.id, bob.id)), ErrorCode.KEY_NOT_FOUND);
        serials.put(alice.id, alicesSerial);
        jdbc.sql("UPDATE identity_certificates SET revoked_at = now(), revocation_reason = 4 WHERE serial = ?")
                .param(alicesSerial)
                .update();

        refused(() -> send(alice, group, 1, Set.of(alice.id, bob.id)), ErrorCode.CERTIFICATE_REVOKED);
        assertThat(lastServerSeq(group)).isZero();
    }

    @Test
    @DisplayName(
            "GRP-03, ADR 0046 (point 4) : un envoi qui court contre une exclusion n'adresse jamais un message à l'exclu hors de sa période")
    void grp03SendRacingAnExclusion() throws Exception {
        TestAccount alice = account("racea");
        TestAccount bob = account("raceb");
        TestAccount carol = account("racec");
        UUID group = TestRelations.group(jdbc, alice.id, bob.id, carol.id);
        groups.journal(group, alice.id, bob.id, carol.id);

        List<Object> outcomes = Race.run(2, index -> {
            if (index == 0) {
                try {
                    return send(alice, group, 1, Set.of(alice.id, bob.id, carol.id))
                            .serverSeq();
                } catch (SealException refused) {
                    return refused.code();
                }
            }
            return groups.remove(alice, group, carol.id)
                    .andReturn()
                    .getResponse()
                    .getStatus();
        });

        assertThat(outcomes.get(1)).isEqualTo(204);
        Long carolsEnd = jdbc.sql("SELECT left_seq FROM membership_periods WHERE conversation_id = ? AND user_id = ?")
                .param(group)
                .param(carol.id)
                .query(Long.class)
                .single();
        if (outcomes.getFirst() instanceof Long serverSeq) {
            assertThat(carolsEnd)
                    .as("message adressé à Carol pendant sa période")
                    .isGreaterThanOrEqualTo(serverSeq);
        } else {
            assertThat(outcomes.getFirst()).isEqualTo(ErrorCode.RECIPIENTS_MISMATCH);
            assertThat(lastServerSeq(group)).isZero();
        }
    }

    private List<Long> serverSeqs(TestAccount reader, UUID conversation, String query) throws Exception {
        return body(history(reader, conversation, query))
                .get("items")
                .valueStream()
                .map(item -> item.get("serverSeq").asLong())
                .toList();
    }

    private JsonNode listed(TestAccount viewer, UUID conversation) throws Exception {
        return body(mvc.perform(viewer.safe(get("/api/v1/conversations"))))
                .get("items")
                .valueStream()
                .filter(item -> item.get("id").asString().equals(conversation.toString()))
                .findFirst()
                .orElseThrow();
    }

    private static List<String> memberIds(JsonNode view) {
        return view.get("members")
                .valueStream()
                .map(member -> member.get("userId").asString() + ":"
                        + member.get("role").asString())
                .toList();
    }

    @Test
    @DisplayName("CNV-07, ADR 0056 (décisions 9, 22 et 23) : un ancien membre relit jusqu'à son départ, rien après, et"
            + " voit le groupe tel qu'à son départ, left: true, sans non-lu ; envoi et pointeur refusés")
    void cnv07FormerMemberRereadsUpToDeparture() throws Exception {
        TestAccount alice = account("cnv7a");
        TestAccount bob = account("cnv7b");
        TestAccount carol = account("cnv7c");
        TestAccount dave = account("cnv7d");
        TestRelations.befriend(jdbc, alice.id, dave.id);
        UUID group = TestRelations.group(jdbc, alice.id, bob.id, carol.id);
        groups.journal(group, alice.id, bob.id, carol.id);
        send(alice, group, 1, Set.of(alice.id, bob.id, carol.id));
        send(carol, group, 1, Set.of(alice.id, bob.id, carol.id));
        groups.leave(bob, group).andExpect(status().isNoContent());
        groups.rename(alice, group, "Après").andExpect(status().isOk());
        groups.add(alice, group, List.of(dave.id)).andExpect(status().isOk());
        send(alice, group, 2, Set.of(alice.id, carol.id, dave.id));
        groups.remove(alice, group, carol.id).andExpect(status().isNoContent());

        assertThat(serverSeqs(bob, group, "")).containsExactly(1L, 2L);
        assertThat(serverSeqs(bob, group, "?before=99")).containsExactly(1L, 2L);
        assertThat(serverSeqs(bob, group, "?after=1")).containsExactly(2L);
        assertThat(serverSeqs(bob, group, "?after=2")).isEmpty();
        assertThat(body(history(bob, group, "?limit=1")).get("next").asLong()).isEqualTo(2);

        JsonNode detail = body(mvc.perform(bob.safe(get("/api/v1/conversations/" + group))));
        for (JsonNode view : List.of(listed(bob, group), detail)) {
            assertThat(view.get("left").asBoolean()).isTrue();
            assertThat(view.get("name").asString()).isEqualTo("Ski");
            assertThat(view.get("lastServerSeq").asLong()).isEqualTo(2);
            // Décision 23 : deux messages jamais lus avant le départ, mais aucun non-lu à vider.
            assertThat(view.get("unreadCount").asLong()).isZero();
            assertThat(view.get("lastEnvelope").get("serverSeq").asLong()).isEqualTo(2);
            assertThat(memberIds(view)).containsExactlyInAnyOrder(alice.id + ":ADMIN", carol.id + ":MEMBER");
        }
        // Périodes : la sienne close à son départ ; celle de Carol, close après, servie ouverte ; Dave, arrivé après,
        // absent.
        assertThat(periodsSeenBy(bob, group))
                .containsExactlyInAnyOrder(alice.id + ":0:null", bob.id + ":0:2", carol.id + ":0:null");

        refused(() -> send(bob, group, 1, Set.of(alice.id, dave.id)), ErrorCode.NOT_FOUND);
        mvc.perform(bob.unsafe(post("/api/v1/conversations/" + group + "/read"), Map.of("upToServerSeq", 2)))
                .andExpect(status().isNotFound());

        JsonNode alices = listed(alice, group);
        assertThat(alices.get("left").asBoolean()).isFalse();
        assertThat(alices.get("name").asString()).isEqualTo("Après");
        assertThat(alices.get("lastServerSeq").asLong()).isEqualTo(3);
        // Exclue après le troisième message, Carol le relit, avec le nom et les membres de son départ.
        assertThat(serverSeqs(carol, group, "")).containsExactly(1L, 2L, 3L);
        JsonNode carols = listed(carol, group);
        assertThat(carols.get("left").asBoolean()).isTrue();
        assertThat(carols.get("name").asString()).isEqualTo("Après");
        assertThat(memberIds(carols)).containsExactlyInAnyOrder(alice.id + ":ADMIN", dave.id + ":MEMBER");
    }

    @Test
    @DisplayName("CNV-07, GRP-05 : un membre revenu relit depuis sa nouvelle arrivée, pas l'intervalle de son absence")
    void cnv07ReturningMemberReadsFromTheNewArrival() throws Exception {
        TestAccount alice = account("cnv7ra");
        TestAccount bob = account("cnv7rb");
        TestRelations.befriend(jdbc, alice.id, bob.id);
        UUID group = TestRelations.group(jdbc, alice.id, bob.id);
        groups.journal(group, alice.id, bob.id);
        send(alice, group, 1, Set.of(alice.id, bob.id));
        groups.leave(bob, group).andExpect(status().isNoContent());
        send(alice, group, 2, Set.of(alice.id));
        groups.add(alice, group, List.of(bob.id)).andExpect(status().isOk());
        send(alice, group, 3, Set.of(alice.id, bob.id));

        assertThat(serverSeqs(bob, group, "")).containsExactly(3L);
        JsonNode view = listed(bob, group);
        assertThat(view.get("left").asBoolean()).isFalse();
        assertThat(view.get("lastServerSeq").asLong()).isEqualTo(3);
    }

    @Test
    @DisplayName("CNV-07, ADR 0056 (décision 22) : sans journal lisible, le groupe quitté n'est ni listé ni servi")
    void cnv07FormerMemberWithoutJournalSeesNothing() throws Exception {
        TestAccount alice = account("cnv7na");
        TestAccount bob = account("cnv7nb");
        UUID group = TestRelations.group(jdbc, alice.id, bob.id);
        TestRelations.leave(jdbc, group, bob.id);

        assertThat(body(mvc.perform(bob.safe(get("/api/v1/conversations"))))
                        .get("items")
                        .valueStream()
                        .map(item -> item.get("id").asString()))
                .doesNotContain(group.toString());
        mvc.perform(bob.safe(get("/api/v1/conversations/" + group)))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("NOT_FOUND"));
        // Décision 29 : l'historique échoue fermé comme la vue.
        history(bob, group, "")
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("NOT_FOUND"));
    }

    @Test
    @DisplayName(
            "CNV-07, ADR 0056 (décision 22) : au même numéro que le départ du lecteur, un membre parti après lui est"
                    + " servi ouvert, un membre arrivé avant lui est servi, un membre arrivé après lui est omis")
    void cnv07DepartureViewAtTheSameServerSeq() throws Exception {
        TestAccount alice = account("cnv7sa");
        TestAccount bob = account("cnv7sb");
        TestAccount carol = account("cnv7sc");
        TestAccount dave = account("cnv7sd");
        TestAccount erin = account("cnv7se");
        TestRelations.befriend(jdbc, alice.id, dave.id);
        TestRelations.befriend(jdbc, alice.id, erin.id);
        UUID group = TestRelations.group(jdbc, alice.id, bob.id, carol.id);
        groups.journal(group, alice.id, bob.id, carol.id);
        send(alice, group, 1, Set.of(alice.id, bob.id, carol.id));
        // Sans message entre eux, tout se passe au serverSeq 1.
        groups.add(alice, group, List.of(dave.id)).andExpect(status().isOk());
        groups.leave(bob, group).andExpect(status().isNoContent());
        groups.leave(carol, group).andExpect(status().isNoContent());
        groups.add(alice, group, List.of(erin.id)).andExpect(status().isOk());

        JsonNode view = body(mvc.perform(bob.safe(get("/api/v1/conversations/" + group))));
        assertThat(memberIds(view))
                .containsExactlyInAnyOrder(alice.id + ":ADMIN", carol.id + ":MEMBER", dave.id + ":MEMBER");
        assertThat(periodsSeenBy(bob, group))
                .containsExactlyInAnyOrder(
                        alice.id + ":0:null", bob.id + ":0:1", carol.id + ":0:null", dave.id + ":1:null");
    }

    @Test
    @DisplayName("CNV-07, ADR 0056 (décision 22) : parti avant le lecteur au même serverSeq puis revenu après lui, un"
            + " membre est servi parti, comme à son départ")
    void cnv07ReturnAfterTheReaderIsNotSeen() throws Exception {
        TestAccount alice = account("cnv7ua");
        TestAccount bob = account("cnv7ub");
        TestAccount carol = account("cnv7uc");
        TestRelations.befriend(jdbc, alice.id, carol.id);
        UUID group = TestRelations.group(jdbc, alice.id, bob.id, carol.id);
        groups.journal(group, alice.id, bob.id, carol.id);
        send(alice, group, 1, Set.of(alice.id, bob.id, carol.id));
        groups.leave(carol, group).andExpect(status().isNoContent());
        groups.leave(bob, group).andExpect(status().isNoContent());
        groups.add(alice, group, List.of(carol.id)).andExpect(status().isOk());

        JsonNode view = body(mvc.perform(bob.safe(get("/api/v1/conversations/" + group))));
        assertThat(memberIds(view)).containsExactly(alice.id + ":ADMIN");
        assertThat(periodsSeenBy(bob, group))
                .containsExactlyInAnyOrder(alice.id + ":0:null", bob.id + ":0:1", carol.id + ":0:1");
    }

    @Test
    @DisplayName("CNV-07, ADR 0056 (décision 30) : deux groupes quittés de la même page, chacun tel qu'à son départ")
    void cnv07TwoLeftGroupsAreEachServedAsAtDeparture() throws Exception {
        TestAccount alice = account("cnv7ta");
        TestAccount bob = account("cnv7tb");
        TestAccount carol = account("cnv7tc");
        UUID ski = TestRelations.group(jdbc, alice.id, bob.id, carol.id);
        groups.journal(ski, alice.id, bob.id, carol.id);
        UUID raquette = TestRelations.group(jdbc, alice.id, bob.id, carol.id);
        groups.journal(raquette, alice.id, bob.id, carol.id);
        groups.rename(alice, raquette, "Raquette").andExpect(status().isOk());
        groups.leave(bob, ski).andExpect(status().isNoContent());
        groups.leave(bob, raquette).andExpect(status().isNoContent());
        groups.rename(alice, ski, "Après").andExpect(status().isOk());

        assertThat(listed(bob, ski).get("name").asString()).isEqualTo("Ski");
        assertThat(listed(bob, raquette).get("name").asString()).isEqualTo("Raquette");
        assertThat(listed(bob, raquette).get("left").asBoolean()).isTrue();
    }

    @Test
    @DisplayName("CNV-07, ADR 0057 (décision 11) : parti, revenu puis retiré, le lecteur voit le groupe tel qu'à son"
            + " dernier départ")
    void cnv07GroupIsServedAsAtTheLastDeparture() throws Exception {
        TestAccount alice = account("cnv7la");
        TestAccount bob = account("cnv7lb");
        TestRelations.befriend(jdbc, alice.id, bob.id);
        UUID group = TestRelations.group(jdbc, alice.id, bob.id);
        groups.journal(group, alice.id, bob.id);
        groups.leave(bob, group).andExpect(status().isNoContent());
        groups.add(alice, group, List.of(bob.id)).andExpect(status().isOk());
        groups.rename(alice, group, "Second").andExpect(status().isOk());
        groups.remove(alice, group, bob.id).andExpect(status().isNoContent());
        groups.rename(alice, group, "Après").andExpect(status().isOk());

        assertThat(listed(bob, group).get("name").asString()).isEqualTo("Second");
        assertThat(listed(bob, group).get("left").asBoolean()).isTrue();
        assertThat(body(mvc.perform(bob.safe(get("/api/v1/conversations/" + group))))
                        .get("name")
                        .asString())
                .isEqualTo("Second");
    }
}

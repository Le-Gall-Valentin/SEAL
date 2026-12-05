package fr.vlegall.seal.conversations.infrastructure.web;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.common.web.Base64Url;
import fr.vlegall.seal.conversations.domain.model.ConversationId;
import fr.vlegall.seal.conversations.domain.model.GroupJournal;
import fr.vlegall.seal.conversations.domain.model.GroupOp;
import fr.vlegall.seal.conversations.domain.model.GroupOpType;
import fr.vlegall.seal.conversations.domain.model.GroupState;
import fr.vlegall.seal.support.AuthClient;
import fr.vlegall.seal.support.RecordingMailSender;
import fr.vlegall.seal.support.SealIntegrationTest;
import fr.vlegall.seal.support.TestAccount;
import fr.vlegall.seal.support.TestGroups;
import fr.vlegall.seal.support.TestRelations;
import java.time.Clock;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.MockMvc;
import tools.jackson.databind.JsonNode;

/** GRP-10 à GRP-12, CNV-07 : opérations de groupe signées et journal, par l'API (ADR 0051). */
@SealIntegrationTest
class GroupOpsIT {

    private static final String CONVERSATIONS = "/api/v1/conversations";

    @Autowired
    private MockMvc mvc;

    @Autowired
    private RecordingMailSender mail;

    @Autowired
    private JdbcClient jdbc;

    @Autowired
    private Clock clock;

    private TestGroups groups;

    @BeforeEach
    void signers() {
        groups = new TestGroups(mvc, jdbc, clock);
    }

    @AfterEach
    void reset() {
        mail.reset();
    }

    private TestAccount account(String prefix) throws Exception {
        return TestAccount.fresh(mvc, mail, prefix);
    }

    private JsonNode ops(TestAccount caller, UUID group, String query) throws Exception {
        return AuthClient.body(mvc.perform(caller.safe(get(CONVERSATIONS + "/" + group + "/ops" + query)))
                .andExpect(status().isOk())
                .andReturn());
    }

    /** L'état que déduit le journal rendu par l'API, comme le fera le client (GRP-12). */
    private static GroupState replay(JsonNode items) {
        List<GroupOp> chain = new ArrayList<>();
        items.forEach(item -> chain.add(new GroupOp(
                new ConversationId(UUID.fromString(item.get("conversationId").asString())),
                item.get("seq").asLong(),
                Base64Url.decode(item.get("prevHash").asString()),
                new UserId(UUID.fromString(item.get("actorId").asString())),
                Base64Url.decode(item.get("actorCertSerial").asString()),
                GroupOpType.fromCode(item.get("type").asInt()),
                item.get("targets")
                        .valueStream()
                        .map(target -> new UserId(UUID.fromString(target.asString())))
                        .toList(),
                item.get("name").asString(),
                Instant.parse(item.get("at").asString()))));
        return GroupJournal.replay(chain);
    }

    @Test
    @DisplayName("GRP-10, GRP-12 : une chaîne CREATE, ADD, RENAME, REMOVE, LEAVE par l'API ; le journal rendu redonne"
            + " les membres, l'administrateur et le nom de la vue")
    void grp12JournalMatchesTheView() throws Exception {
        TestAccount alice = account("jna");
        TestAccount bob = account("jnb");
        TestAccount carol = account("jnc");
        TestRelations.befriend(jdbc, alice.id, bob.id);
        TestRelations.befriend(jdbc, bob.id, carol.id);
        UUID group = groups.createdId(alice, List.of(bob.id));

        groups.add(bob, group, List.of(carol.id)).andExpect(status().isOk());
        groups.rename(alice, group, "Révisions").andExpect(status().isOk());
        groups.remove(alice, group, bob.id).andExpect(status().isNoContent());
        groups.leave(alice, group).andExpect(status().isNoContent());

        JsonNode journal = ops(carol, group, "");
        assertThat(journal.get("items")).hasSize(5);
        assertThat(journal.get("next").isNull()).isTrue();
        GroupState state = replay(journal.get("items"));
        assertThat(state.arrivals().keySet()).containsExactly(new UserId(carol.id));
        assertThat(state.admin()).contains(new UserId(carol.id));
        JsonNode view = AuthClient.body(
                mvc.perform(carol.safe(get(CONVERSATIONS + "/" + group))).andReturn());
        assertThat(view.get("name").asString()).isEqualTo(state.name()).isEqualTo("Révisions");
        assertThat(view.get("members").get(0).get("role").asString()).isEqualTo("ADMIN");
    }

    @Test
    @DisplayName("GRP-10 : une opération signée par un autre compte donne 422 INVALID_SIGNATURE, sans écriture")
    void grp10ForeignSignatureIsRefused() throws Exception {
        TestAccount alice = account("sga");
        TestAccount bob = account("sgb");
        TestRelations.befriend(jdbc, alice.id, bob.id);
        UUID group = groups.createdId(alice, List.of(bob.id));
        Map<String, Object> forged = new HashMap<>(groups.op(bob.id, group, GroupOpType.RENAME, List.of(), "Pris"));
        forged.put(
                "actorCertSerial",
                groups.op(alice.id, group, GroupOpType.RENAME, List.of(), "Pris")
                        .get("actorCertSerial"));

        mvc.perform(alice.unsafe(
                        org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch(
                                CONVERSATIONS + "/" + group),
                        Map.of("name", "Pris", "op", forged)))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.code").value("INVALID_SIGNATURE"));
        assertThat(ops(alice, group, "").get("items")).hasSize(1);
    }

    @Test
    @DisplayName("GRP-10, ADR 0051 (décision 4) : un certificat inconnu donne 404 KEY_NOT_FOUND ; révoqué avant at, 403"
            + " CERTIFICATE_REVOKED ; rien de journalisé")
    void grp10ActorCertificateIsChecked() throws Exception {
        TestAccount alice = account("cka");
        TestAccount bob = account("ckb");
        TestRelations.befriend(jdbc, alice.id, bob.id);
        UUID group = groups.createdId(alice, List.of(bob.id));
        Map<String, Object> unknown = new HashMap<>(groups.op(alice.id, group, GroupOpType.RENAME, List.of(), "Un"));
        unknown.put("actorCertSerial", Base64Url.encode(new byte[16]));

        mvc.perform(alice.unsafe(
                        org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch(
                                CONVERSATIONS + "/" + group),
                        Map.of("name", "Un", "op", unknown)))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("KEY_NOT_FOUND"));
        Map<String, Object> revoked = groups.op(alice.id, group, GroupOpType.RENAME, List.of(), "Deux");
        jdbc.sql("UPDATE identity_certificates SET revoked_at = now() - interval '1 hour', revocation_reason = 1"
                        + " WHERE user_id = ?")
                .param(alice.id)
                .update();
        mvc.perform(alice.unsafe(
                        org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch(
                                CONVERSATIONS + "/" + group),
                        Map.of("name", "Deux", "op", revoked)))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("CERTIFICATE_REVOKED"));
        assertThat(ops(bob, group, "").get("items")).hasSize(1);
    }

    @Test
    @DisplayName("GRP-11, ADR 0051 (décision 1) : un identifiant de groupe déjà pris donne 409 STALE_GROUP_STATE ; une"
            + " opération au seq dépassé aussi")
    void grp11StaleOpsGive409() throws Exception {
        TestAccount alice = account("sta");
        TestAccount bob = account("stb");
        TestRelations.befriend(jdbc, alice.id, bob.id);
        UUID group = groups.createdId(alice, List.of(bob.id));

        groups.create(alice, group, "Autre", List.of(bob.id))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("STALE_GROUP_STATE"));
        Map<String, Object> early = groups.op(alice.id, group, GroupOpType.RENAME, List.of(), "Un");
        groups.rename(alice, group, "Deux").andExpect(status().isOk());
        mvc.perform(alice.unsafe(
                        org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch(
                                CONVERSATIONS + "/" + group),
                        Map.of("name", "Un", "op", early)))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("STALE_GROUP_STATE"));
    }

    @Test
    @DisplayName("GRP-11, ADR 0051 (décision 1) : CREATE sur l'identifiant d'une conversation directe donne 409"
            + " STALE_GROUP_STATE, sans rien journaliser")
    void adr0051CreateOnADirectIdIsStale() throws Exception {
        TestAccount alice = account("cda");
        TestAccount bob = account("cdb");
        TestRelations.befriend(jdbc, alice.id, bob.id);
        UUID direct = UUID.fromString(AuthClient.body(
                        mvc.perform(alice.unsafe(post(CONVERSATIONS + "/direct"), Map.of("userId", bob.id)))
                                .andExpect(status().isCreated())
                                .andReturn())
                .get("conversation")
                .get("id")
                .asString());

        groups.create(alice, direct, "Détourné", List.of(bob.id))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("STALE_GROUP_STATE"));
        assertThat(jdbc.sql("SELECT count(*) FROM group_ops WHERE conversation_id = ?")
                        .param(direct)
                        .query(Long.class)
                        .single())
                .isZero();
    }

    @Test
    @DisplayName(
            "CNV-07, GRP-12 : un ancien membre lit le journal jusqu'à son départ ; un tiers reçoit 404 ; pagination")
    void cnv07FormerMemberReadsUpToDeparture() throws Exception {
        TestAccount alice = account("fma");
        TestAccount bob = account("fmb");
        TestAccount carol = account("fmc");
        TestAccount stranger = account("fms");
        TestRelations.befriend(jdbc, alice.id, bob.id);
        TestRelations.befriend(jdbc, alice.id, carol.id);
        UUID group = groups.createdId(alice, List.of(bob.id, carol.id));
        groups.leave(bob, group).andExpect(status().isNoContent());
        groups.rename(alice, group, "Après").andExpect(status().isOk());

        JsonNode bobs = ops(bob, group, "");
        assertThat(bobs.get("items")).hasSize(2);
        assertThat(bobs.get("items").get(1).get("type").asInt()).isEqualTo(4);
        JsonNode first = ops(carol, group, "?limit=2");
        assertThat(first.get("items")).hasSize(2);
        assertThat(first.get("next").asLong()).isEqualTo(2);
        assertThat(ops(carol, group, "?after=2").get("items")).hasSize(1);
        mvc.perform(stranger.safe(get(CONVERSATIONS + "/" + group + "/ops")))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("NOT_FOUND"));
        mvc.perform(carol.safe(get(CONVERSATIONS + "/" + group + "/ops?limit=51")))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"));
    }

    private org.springframework.test.web.servlet.ResultActions certificate(TestAccount caller, UUID owner)
            throws Exception {
        return mvc.perform(caller.safe(get("/api/v1/keys/certificates/"
                + Base64Url.encode(groups.signer(owner).serial()))));
    }

    @Test
    @DisplayName(
            "GRP-12, ADR 0052 (décision 1) : le certificat d'un acteur du journal se lit par qui lit son opération,"
                    + " même arrivé après son départ ; pas par un ancien membre parti avant elle, ni par un tiers")
    void adr0052JournalActorCertificateReads() throws Exception {
        TestAccount alice = account("aca");
        TestAccount bob = account("acb");
        TestAccount carol = account("acc");
        TestAccount dave = account("acd");
        TestAccount stranger = account("acs");
        TestRelations.befriend(jdbc, alice.id, bob.id);
        TestRelations.befriend(jdbc, alice.id, carol.id);
        TestRelations.befriend(jdbc, bob.id, dave.id);
        UUID group = groups.createdId(alice, List.of(bob.id, carol.id));
        groups.leave(carol, group).andExpect(status().isNoContent());
        groups.leave(alice, group).andExpect(status().isNoContent());
        groups.add(bob, group, List.of(dave.id)).andExpect(status().isOk());

        certificate(dave, alice.id).andExpect(status().isOk());
        certificate(carol, alice.id).andExpect(status().isOk());
        certificate(carol, bob.id)
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("KEY_NOT_FOUND"));
        certificate(stranger, alice.id)
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("KEY_NOT_FOUND"));

        // ADR 0053 (décision 6) : un certificat d'Alice qui ne signe aucune opération lisible n'est pas servi.
        jdbc.sql("UPDATE identity_certificates SET revoked_at = now(), revocation_reason = 4 WHERE user_id = ?")
                .param(alice.id)
                .update();
        byte[] renewed = fr.vlegall.seal.support.TestMessages.certify(jdbc, alice.id);
        // Contrôles positifs : le nouveau certificat existe pour son titulaire, et l'ancien reste servi au titre du
        // journal.
        mvc.perform(alice.safe(get("/api/v1/keys/certificates/" + Base64Url.encode(renewed))))
                .andExpect(status().isOk());
        certificate(dave, alice.id).andExpect(status().isOk());
        for (TestAccount reader : List.of(carol, dave)) {
            mvc.perform(reader.safe(get("/api/v1/keys/certificates/" + Base64Url.encode(renewed))))
                    .andExpect(status().isNotFound())
                    .andExpect(jsonPath("$.code").value("KEY_NOT_FOUND"));
        }
    }

    @Test
    @DisplayName("GRP-10, QA-05 : une action sans op est refusée en 400 ; une action de P0 non signée n'existe plus")
    void grp10UnsignedActionIsRefused() throws Exception {
        TestAccount alice = account("una");
        TestAccount bob = account("unb");
        TestRelations.befriend(jdbc, alice.id, bob.id);
        UUID group = groups.createdId(alice, List.of(bob.id));

        mvc.perform(bob.unsafe(post(CONVERSATIONS + "/" + group + "/leave"), null))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"));
        assertThat(ops(alice, group, "").get("items")).hasSize(1);
    }

    @Test
    @DisplayName("QA-05, SEC-01, ADR 0053 : champ inconnu (dans op ou à côté), op malformé ou daté hors tolérance :"
            + " 400 VALIDATION_FAILED, rien de journalisé")
    void qa05MalformedSignedBodiesAreRefused() throws Exception {
        TestAccount alice = account("mfa");
        TestAccount bob = account("mfb");
        TestRelations.befriend(jdbc, alice.id, bob.id);
        UUID group = groups.createdId(alice, List.of(bob.id));
        Map<String, Object> op = groups.op(alice.id, group, GroupOpType.RENAME, List.of(), "Autre");
        Map<String, Object> extraInOp = new HashMap<>(op);
        extraInOp.put("targets", List.of());
        Map<String, Object> shortHash = new HashMap<>(op);
        shortHash.put("prevHash", Base64Url.encode(new byte[31]));
        Map<String, Object> badSignature = new HashMap<>(op);
        badSignature.put("signature", "!!");
        Map<String, Object> microseconds = new HashMap<>(op);
        // Une microseconde de plus que l'at signé : seule la précision fait refuser (PROTOCOL.md, ISO 8601 en ms).
        microseconds.put(
                "at", Instant.parse((String) op.get("at")).plusNanos(1_000).toString());
        List<Map<String, Object>> bodies = List.of(
                Map.of("name", "Autre", "op", extraInOp),
                Map.of("name", "Autre", "op", op, "extra", true),
                Map.of("name", "Autre", "op", shortHash),
                Map.of("name", "Autre", "op", badSignature),
                Map.of("name", "Autre", "op", microseconds));

        for (Map<String, Object> body : bodies) {
            mvc.perform(alice.unsafe(
                            org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch(
                                    CONVERSATIONS + "/" + group),
                            body))
                    .andExpect(status().isBadRequest())
                    .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"));
        }
        Map<String, Object> skewed = new HashMap<>(op);
        skewed.put("at", Instant.parse((String) op.get("at")).minusSeconds(360).toString());
        mvc.perform(alice.unsafe(
                        org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch(
                                CONVERSATIONS + "/" + group),
                        Map.of("name", "Autre", "op", skewed)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"))
                .andExpect(jsonPath("$.fields[0]").value("op"));
        mvc.perform(bob.unsafe(post(CONVERSATIONS + "/" + group + "/leave"), Map.of("op", op, "extra", true)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"));
        assertThat(ops(alice, group, "").get("items")).hasSize(1);
    }
}

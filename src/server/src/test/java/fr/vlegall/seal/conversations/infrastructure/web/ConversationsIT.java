package fr.vlegall.seal.conversations.infrastructure.web;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.request;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import fr.vlegall.seal.conversations.domain.model.GroupOpType;
import fr.vlegall.seal.support.AuthClient;
import fr.vlegall.seal.support.RecordingMailSender;
import fr.vlegall.seal.support.SealIntegrationTest;
import fr.vlegall.seal.support.TestAccount;
import fr.vlegall.seal.support.TestGroups;
import fr.vlegall.seal.support.TestRelations;
import java.time.Clock;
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
import org.springframework.http.HttpMethod;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import tools.jackson.databind.JsonNode;

/** CNV-01, CNV-03, CNV-04, CNV-06, GRP-01 à GRP-03, FRD-21, SEC-01, QA-05 : routes des conversations (ADR 0039). */
@SealIntegrationTest
class ConversationsIT {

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

    /** L'identifiant de la conversation au bout de {@code path}. */
    private static UUID id(String path) {
        return UUID.fromString(path.substring(path.lastIndexOf('/') + 1));
    }

    /** {@code op} de CREATE signé pour {@code caller}, pour un corps de création écrit à la main. */
    private Map<String, Object> createOp(TestAccount caller, UUID id, List<UUID> members) {
        List<UUID> targets = new ArrayList<>(members);
        targets.add(caller.id);
        return groups.op(caller.id, id, GroupOpType.CREATE, targets, "Ski");
    }

    @AfterEach
    void reset() {
        mail.reset();
    }

    private TestAccount account(String prefix) throws Exception {
        return TestAccount.fresh(mvc, mail, prefix);
    }

    private ResultActions direct(TestAccount caller, UUID other) throws Exception {
        return mvc.perform(caller.unsafe(post(CONVERSATIONS + "/direct"), Map.of("userId", other)));
    }

    private ResultActions group(TestAccount caller, String name, List<UUID> members) throws Exception {
        return groups.create(caller, name, members);
    }

    private String groupOk(TestAccount caller, List<UUID> members) throws Exception {
        return AuthClient.body(group(caller, "Ski du dimanche", members)
                        .andExpect(status().isCreated())
                        .andReturn())
                .get("id")
                .asString();
    }

    private JsonNode read(TestAccount caller, String path) throws Exception {
        return AuthClient.body(
                mvc.perform(caller.safe(get(path))).andExpect(status().isOk()).andReturn());
    }

    @Test
    @DisplayName("CNV-01 : 201 et created true à la création, puis 200 et created false, dans l'autre sens")
    void cnv01DirectIsCreatedThenFound() throws Exception {
        TestAccount me = account("cnvd");
        TestAccount friend = account("cnvf");
        TestRelations.befriend(jdbc, me.id, friend.id);

        JsonNode created = AuthClient.body(
                direct(me, friend.id).andExpect(status().isCreated()).andReturn());
        JsonNode found =
                AuthClient.body(direct(friend, me.id).andExpect(status().isOk()).andReturn());

        assertThat(created.get("created").asBoolean()).isTrue();
        assertThat(found.get("created").asBoolean()).isFalse();
        JsonNode conversation = created.get("conversation");
        assertThat(found.get("conversation").get("id").asString())
                .isEqualTo(conversation.get("id").asString());
        assertThat(conversation.get("type").asString()).isEqualTo("DIRECT");
        assertThat(conversation.get("name").isNull()).isTrue();
        assertThat(conversation.get("members")).hasSize(2);
        assertThat(conversation.get("lastServerSeq").asLong()).isZero();
        assertThat(conversation.get("unreadCount").asLong()).isZero();
        assertThat(conversation.get("lastSenderSeq").isNull()).isTrue();
        assertThat(conversation.get("lastEnvelope").isNull()).isTrue();
        assertThat(conversation.get("createdAt").asString()).endsWith("Z");
    }

    @Test
    @DisplayName(
            "FRD-21, ADR 0039 (point 2) : non-ami, soi-même, ancien ami : 403 NOT_FRIENDS ; la directe reste lisible")
    void frd21NonFriendsAreRefusedAlike() throws Exception {
        TestAccount me = account("frdm");
        TestAccount friend = account("frdf");
        TestRelations.befriend(jdbc, me.id, friend.id);
        String id = AuthClient.body(direct(me, friend.id).andReturn())
                .get("conversation")
                .get("id")
                .asString();
        jdbc.sql("DELETE FROM friendships WHERE ? IN (user_low, user_high)")
                .param(me.id)
                .update();

        List<String> bodies = new ArrayList<>();
        for (UUID other : List.of(friend.id, me.id, account("frds").id, UUID.randomUUID())) {
            bodies.add(direct(me, other)
                    .andExpect(status().isForbidden())
                    .andExpect(jsonPath("$.code").value("NOT_FRIENDS"))
                    .andReturn()
                    .getResponse()
                    .getContentAsString());
        }
        // Octet pour octet : rien ne distingue un ancien ami, soi-même, un tiers ou un compte inconnu.
        assertThat(bodies).containsOnly(bodies.getFirst());
        assertThat(read(me, CONVERSATIONS + "/" + id).get("id").asString()).isEqualTo(id);
        // FRD-11 : la directe d'un ancien ami reste listée.
        assertThat(read(me, CONVERSATIONS)
                        .get("items")
                        .valueStream()
                        .map(item -> item.get("id").asString()))
                .contains(id);
    }

    @Test
    @DisplayName(
            "CNV-03, GRP-02 : groupe d'amis créé (201) ; un non-ami, un doublon, un nom ou une liste hors bornes refusés")
    void cnv03GroupCreationAndRefusals() throws Exception {
        TestAccount me = account("grpm");
        TestAccount a = account("grpa");
        TestAccount b = account("grpb");
        TestRelations.befriend(jdbc, me.id, a.id);
        TestRelations.befriend(jdbc, me.id, b.id);

        JsonNode created = AuthClient.body(group(me, "Ski du dimanche", List.of(a.id, b.id))
                .andExpect(status().isCreated())
                .andReturn());
        assertThat(created.get("type").asString()).isEqualTo("GROUP");
        assertThat(created.get("name").asString()).isEqualTo("Ski du dimanche");
        assertThat(created.get("members")).hasSize(3);
        List<String> admins = new ArrayList<>();
        created.get("members").forEach(m -> {
            if ("ADMIN".equals(m.get("role").asString())) {
                admins.add(m.get("userId").asString());
            }
        });
        assertThat(admins).containsExactly(me.id.toString());

        group(me, "Ski", List.of(a.id, account("grps").id))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("NOT_FRIENDS"));
        group(me, "Ski", List.of(a.id, a.id))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"))
                .andExpect(jsonPath("$.fields[0]").value("memberIds"));
        group(me, "x".repeat(65), List.of(a.id))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"))
                .andExpect(jsonPath("$.fields[0]").value("name"));
        group(me, "Ski", List.of())
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"))
                .andExpect(jsonPath("$.fields[0]").value("memberIds"));
        Map<String, Object> nullList = new HashMap<>();
        UUID unused = groups.newId();
        nullList.put("conversationId", unused);
        nullList.put("name", "Ski");
        nullList.put("memberIds", null);
        nullList.put("op", createOp(me, unused, List.of(a.id)));
        mvc.perform(me.unsafe(post(CONVERSATIONS + "/group"), nullList))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"))
                .andExpect(jsonPath("$.fields[0]").value("memberIds"));
        List<UUID> withNull = new ArrayList<>();
        withNull.add(null);
        mvc.perform(me.unsafe(
                        post(CONVERSATIONS + "/group"),
                        Map.of(
                                "conversationId",
                                unused,
                                "name",
                                "Ski",
                                "memberIds",
                                withNull,
                                "op",
                                createOp(me, unused, List.of(a.id)))))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"))
                .andExpect(jsonPath("$.fields[0]").value("memberIds[0]"));
        List<UUID> fifty = new ArrayList<>();
        for (int i = 0; i < 50; i++) {
            fifty.add(UUID.randomUUID());
        }
        group(me, "Ski", fifty)
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"))
                .andExpect(jsonPath("$.fields[0]").value("memberIds"));
        mvc.perform(me.unsafe(
                        post(CONVERSATIONS + "/group"),
                        Map.of(
                                "conversationId",
                                unused,
                                "name",
                                "Ski",
                                "memberIds",
                                List.of(a.id),
                                "op",
                                createOp(me, unused, List.of(a.id)),
                                "x",
                                1)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"));
    }

    @Test
    @DisplayName("CNV-03, GRP-03 : la réponse d'une création ou d'un ajout est celle que GET rend ensuite")
    void cnv03WriteResponsesMatchTheRead() throws Exception {
        TestAccount me = account("rspm");
        List<UUID> friends = new ArrayList<>();
        for (int i = 0; i < 10; i++) {
            TestAccount friend = account("rspf");
            TestRelations.befriend(jdbc, me.id, friend.id);
            friends.add(friend.id);
        }
        JsonNode created = AuthClient.body(group(me, "Ski", friends.subList(0, 4))
                .andExpect(status().isCreated())
                .andReturn());
        String path = CONVERSATIONS + "/" + created.get("id").asString();
        assertThat(created).isEqualTo(read(me, path));

        JsonNode added = AuthClient.body(groups.add(me, id(path), friends.subList(4, 10))
                .andExpect(status().isOk())
                .andReturn());

        assertThat(added).isEqualTo(read(me, path));
    }

    @Test
    @DisplayName("FRD-21, ADR 0039 (point 2) : un ami au compte inactif reçoit 403 NOT_FRIENDS partout, sans écriture")
    void frd21InactiveFriendIsRefusedEverywhere() throws Exception {
        TestAccount me = account("frim");
        TestAccount friend = account("frif");
        TestAccount gone = account("frig");
        TestRelations.befriend(jdbc, me.id, friend.id);
        TestRelations.befriend(jdbc, me.id, gone.id);
        String path = CONVERSATIONS + "/" + groupOk(me, List.of(friend.id));
        TestRelations.deactivate(jdbc, gone.id);

        List<ResultActions> refusals = List.of(
                direct(me, gone.id),
                group(me, "Ski", List.of(friend.id, gone.id)),
                groups.add(me, id(path), List.of(gone.id)));

        for (ResultActions refusal : refusals) {
            refusal.andExpect(status().isForbidden())
                    .andExpect(jsonPath("$.code").value("NOT_FRIENDS"));
        }
        assertThat(jdbc.sql("SELECT count(*) FROM conversation_members WHERE user_id = ?")
                        .param(gone.id)
                        .query(Long.class)
                        .single())
                .isZero();
    }

    @Test
    @DisplayName(
            "ACC-03, GRP-01, ADR 0040 : un nom de groupe avec un caractère invisible est refusé, à la création et au"
                    + " renommage")
    void grp01InvisibleCharacterInGroupNameIsRefused() throws Exception {
        TestAccount me = account("grpi");
        TestAccount friend = account("grpj");
        TestRelations.befriend(jdbc, me.id, friend.id);
        String path = CONVERSATIONS + "/" + groupOk(me, List.of(friend.id));
        String hidden = "S" + Character.toString(0x200B) + "ki";

        group(me, hidden, List.of(friend.id))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"))
                .andExpect(jsonPath("$.fields[0]").value("name"));
        groups.rename(me, id(path), hidden)
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"))
                .andExpect(jsonPath("$.fields[0]").value("name"));
        assertThat(read(me, path).get("name").asString()).isEqualTo("Ski du dimanche");
    }

    @Test
    @DisplayName(
            "GRP-03 : ajout par un membre, droits de l'administrateur, NOT_A_MEMBER, renommage, départ et successeur")
    void grp03GroupActions() throws Exception {
        TestAccount admin = account("grad");
        TestAccount member = account("grme");
        TestAccount newcomer = account("grne");
        TestRelations.befriend(jdbc, admin.id, member.id);
        TestRelations.befriend(jdbc, member.id, newcomer.id);
        String id = groupOk(admin, List.of(member.id));
        String path = CONVERSATIONS + "/" + id;

        groups.add(member, id(path), List.of(newcomer.id))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.members.length()").value(3));
        // GRP-10, ADR 0051 : un membre déjà actif parmi les arrivants est refusé ; l'opération signée ne s'amende pas.
        groups.add(admin, id(path), List.of(member.id))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"));
        groups.remove(member, id(path), newcomer.id)
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));
        groups.remove(admin, id(path), UUID.randomUUID())
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("NOT_A_MEMBER"));
        groups.remove(admin, id(path), newcomer.id).andExpect(status().isNoContent());
        groups.rename(admin, id(path), "Autre nom")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.name").value("Autre nom"));
        groups.leave(admin, id(path)).andExpect(status().isNoContent());

        JsonNode after = read(member, path);
        assertThat(after.get("members")).hasSize(1);
        assertThat(after.get("members").get(0).get("role").asString()).isEqualTo("ADMIN");
        // CNV-07, ADR 0056 (décision 22) : l'ancien membre relit le groupe tel qu'à son départ, sans plus y agir.
        mvc.perform(admin.safe(get(path)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.left").value(true))
                .andExpect(jsonPath("$.name").value("Autre nom"));
        groups.rename(admin, id(path), "Encore")
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("NOT_FOUND"));
    }

    @Test
    @DisplayName(
            "CNV-06, ADR 0039 (point 3) : un non-membre reçoit 404 partout ; une directe refuse les actions de groupe")
    void cnv06NonMembersGetNotFoundAndDirectRefusesGroupActions() throws Exception {
        TestAccount admin = account("nmad");
        TestAccount member = account("nmme");
        TestAccount stranger = account("nmst");
        TestRelations.befriend(jdbc, admin.id, member.id);
        String path = CONVERSATIONS + "/" + groupOk(admin, List.of(member.id));

        for (ResultActions result : List.of(
                mvc.perform(stranger.safe(get(path))),
                groups.rename(stranger, id(path), "Autre"),
                groups.add(stranger, id(path), List.of(member.id)),
                groups.remove(stranger, id(path), member.id),
                groups.leave(stranger, id(path)),
                mvc.perform(admin.safe(get(CONVERSATIONS + "/" + UUID.randomUUID()))))) {
            result.andExpect(status().isNotFound()).andExpect(jsonPath("$.code").value("NOT_FOUND"));
        }
        String pair = CONVERSATIONS + "/"
                + AuthClient.body(direct(admin, member.id).andReturn())
                        .get("conversation")
                        .get("id")
                        .asString();
        groups.leave(admin, id(pair))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));
        groups.rename(admin, id(pair), "Autre")
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));
    }

    @Test
    @DisplayName("CNV-04 : liste paginée par identifiant ; limit hors de 1 à 50 ou after mal formé : 400")
    void cnv04ListIsPaginated() throws Exception {
        TestAccount me = account("lstm");
        TestAccount friend = account("lstf");
        TestRelations.befriend(jdbc, me.id, friend.id);
        String first = groupOk(me, List.of(friend.id));
        String second = groupOk(me, List.of(friend.id));

        JsonNode page = read(me, CONVERSATIONS + "?limit=1");
        assertThat(page.get("items")).hasSize(1);
        assertThat(page.get("items").get(0).get("id").asString()).isEqualTo(first);
        JsonNode next =
                read(me, CONVERSATIONS + "?limit=1&after=" + page.get("next").asString());
        assertThat(next.get("items").get(0).get("id").asString()).isEqualTo(second);
        assertThat(next.get("next").isNull()).isTrue();
        for (String query : List.of("?limit=0", "?limit=51", "?after=pas-un-uuid")) {
            mvc.perform(me.safe(get(CONVERSATIONS + query)))
                    .andExpect(status().isBadRequest())
                    .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"));
        }
    }

    @Test
    @DisplayName(
            "QA-05 : 401 sans session, 403 sans jeton CSRF ; méthode hors de 14.5 et historique refusés par défaut")
    void qa05AccessControl() throws Exception {
        TestAccount me = account("qacm");
        TestAccount friend = account("qacf");
        TestRelations.befriend(jdbc, me.id, friend.id);
        String path = CONVERSATIONS + "/" + groupOk(me, List.of(friend.id));
        AuthClient anonymous = new AuthClient(mvc, mail);

        mvc.perform(anonymous.from(get(CONVERSATIONS)))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("UNAUTHENTICATED"));
        mvc.perform(anonymous.unsafe(post(CONVERSATIONS + "/direct"), null, Map.of("userId", friend.id)))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("UNAUTHENTICATED"));
        mvc.perform(me.client.from(post(CONVERSATIONS + "/direct")).cookie(me.session))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));
        mvc.perform(me.client.from(post(path + "/leave")).cookie(me.session))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));
        mvc.perform(me.unsafe(put(path), Map.of("name", "Autre")))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));
        // ADR 0046 : l'historique est ouvert au lot 4 ; lecture sûre, sans jeton CSRF, pour un membre.
        mvc.perform(me.safe(get(path + "/messages"))).andExpect(status().isOk());
    }

    @Test
    @DisplayName(
            "QA-05 : chaque route exige la session (401) et le jeton CSRF (403, sans écriture), puis atteint son handler")
    void qa05EachRouteRequiresSessionAndCsrfThenReachesItsHandler() throws Exception {
        TestAccount admin = account("qrad");
        TestAccount member = account("qrme");
        TestAccount stranger = account("qrst");
        TestRelations.befriend(jdbc, admin.id, member.id);
        String path = CONVERSATIONS + "/" + groupOk(admin, List.of(member.id));
        AuthClient anonymous = new AuthClient(mvc, mail);
        record Route(HttpMethod method, String path, Map<String, ?> body) {}
        UUID other = groups.newId();
        UUID group = id(path);
        List<Route> unsafeRoutes = List.of(
                new Route(HttpMethod.POST, CONVERSATIONS + "/direct", Map.of("userId", admin.id)),
                new Route(
                        HttpMethod.POST,
                        CONVERSATIONS + "/group",
                        Map.of(
                                "conversationId",
                                other,
                                "name",
                                "Ski",
                                "memberIds",
                                List.of(admin.id),
                                "op",
                                createOp(stranger, other, List.of(admin.id)))),
                new Route(
                        HttpMethod.POST,
                        path + "/members",
                        Map.of(
                                "userIds",
                                List.of(admin.id),
                                "op",
                                groups.op(stranger.id, group, GroupOpType.ADD, List.of(admin.id), ""))),
                new Route(
                        HttpMethod.DELETE,
                        path + "/members/" + member.id,
                        Map.of("op", groups.op(stranger.id, group, GroupOpType.REMOVE, List.of(member.id), ""))),
                new Route(
                        HttpMethod.POST,
                        path + "/leave",
                        Map.of("op", groups.op(stranger.id, group, GroupOpType.LEAVE, List.of(), ""))),
                new Route(
                        HttpMethod.PATCH,
                        path,
                        Map.of(
                                "name",
                                "Autre",
                                "op",
                                groups.op(stranger.id, group, GroupOpType.RENAME, List.of(), "Autre"))));

        for (String safe : List.of(CONVERSATIONS, path, path + "/ops")) {
            mvc.perform(anonymous.from(get(safe)))
                    .andExpect(status().isUnauthorized())
                    .andExpect(jsonPath("$.code").value("UNAUTHENTICATED"));
        }
        mvc.perform(stranger.safe(get(CONVERSATIONS))).andExpect(status().isOk());
        for (String hidden : List.of(path, path + "/ops")) {
            mvc.perform(stranger.safe(get(hidden)))
                    .andExpect(status().isNotFound())
                    .andExpect(jsonPath("$.code").value("NOT_FOUND"));
        }
        for (Route route : unsafeRoutes) {
            var anonymousRequest = request(route.method(), route.path());
            mvc.perform(anonymous.unsafe(anonymousRequest, null, route.body()))
                    .andExpect(status().isUnauthorized())
                    .andExpect(jsonPath("$.code").value("UNAUTHENTICATED"));
            mvc.perform(admin.client.from(request(route.method(), route.path())).cookie(admin.session))
                    .andExpect(status().isForbidden())
                    .andExpect(jsonPath("$.code").value("FORBIDDEN"));
            // Le matcher de la route existe : avec le jeton, un tiers atteint le handler, qui refuse avec son propre
            // code.
            var reached = mvc.perform(stranger.unsafe(request(route.method(), route.path()), route.body()))
                    .andReturn()
                    .getResponse();
            assertThat(reached.getStatus())
                    .as(route.method() + " " + route.path())
                    .isIn(403, 404);
            assertThat(reached.getContentAsString())
                    .as(route.method() + " " + route.path())
                    .doesNotContain("\"FORBIDDEN\"");
        }
        JsonNode unchanged = read(admin, path);
        assertThat(unchanged.get("name").asString()).isEqualTo("Ski du dimanche");
        assertThat(unchanged.get("members")).hasSize(2);
    }

    @Test
    @DisplayName(
            "SEC-01 : champ inconnu, nom de 65 caractères, 50 identifiants refusés en 400 ; 49 passent la validation")
    void sec01BodiesOfEveryRouteAreValidated() throws Exception {
        TestAccount admin = account("vlad");
        TestAccount member = account("vlme");
        TestRelations.befriend(jdbc, admin.id, member.id);
        String path = CONVERSATIONS + "/" + groupOk(admin, List.of(member.id));
        List<UUID> fortyNine = new ArrayList<>();
        for (int i = 0; i < 49; i++) {
            fortyNine.add(UUID.randomUUID());
        }
        List<UUID> fifty = new ArrayList<>(fortyNine);
        fifty.add(UUID.randomUUID());

        for (ResultActions result : List.of(
                mvc.perform(admin.unsafe(post(CONVERSATIONS + "/direct"), Map.of("userId", member.id, "x", 1))),
                mvc.perform(admin.unsafe(
                        post(path + "/members"),
                        Map.of("userIds", List.of(member.id), "op", addOp(admin, path), "x", 1))),
                mvc.perform(admin.unsafe(patch(path), Map.of("name", "Autre", "op", addOp(admin, path), "x", 1))))) {
            result.andExpect(status().isBadRequest())
                    .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"));
        }
        Map<String, Object> nullList = new HashMap<>();
        nullList.put("userIds", null);
        nullList.put("op", addOp(admin, path));
        for (var invalid : List.of(
                Map.entry(mvc.perform(admin.unsafe(post(path + "/members"), nullList)), "userIds"),
                Map.entry(groups.rename(admin, id(path), "x".repeat(65)), "name"),
                Map.entry(groups.add(admin, id(path), fifty), "userIds"),
                Map.entry(
                        mvc.perform(admin.unsafe(
                                post(path + "/members"),
                                Map.of("userIds", List.of(member.id, member.id), "op", addOp(admin, path)))),
                        "userIds"))) {
            invalid.getKey()
                    .andExpect(status().isBadRequest())
                    .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"))
                    .andExpect(jsonPath("$.fields[0]").value(invalid.getValue()));
        }
        groups.add(admin, id(path), fortyNine)
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("NOT_FRIENDS"));
    }

    /** {@code op} d'un ADD bien formé, pour un corps refusé avant sa vérification. */
    private Map<String, Object> addOp(TestAccount caller, String path) {
        return groups.op(caller.id, id(path), GroupOpType.ADD, List.of(UUID.randomUUID()), "");
    }

    @Test
    @DisplayName("SEC-01, ADR 0039 (point 1) : plus de 16 Kio sous /conversations répond 413 REQUEST_REJECTED")
    void sec01BodyAbove16KiBIsRejected() throws Exception {
        TestAccount me = account("bigm");

        mvc.perform(me.unsafe(
                        post(CONVERSATIONS + "/group"), Map.of("name", "x".repeat(17 * 1024), "memberIds", List.of())))
                .andExpect(status().isContentTooLarge())
                .andExpect(jsonPath("$.code").value("REQUEST_REJECTED"));
    }
}

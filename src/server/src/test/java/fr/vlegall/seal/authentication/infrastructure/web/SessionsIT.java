package fr.vlegall.seal.authentication.infrastructure.web;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import fr.vlegall.seal.security.session.SessionsEndedEvent;
import fr.vlegall.seal.support.AuthClient;
import fr.vlegall.seal.support.MutableClock;
import fr.vlegall.seal.support.RecordingMailSender;
import fr.vlegall.seal.support.SealIntegrationTest;
import fr.vlegall.seal.support.TestAccount;
import jakarta.servlet.http.Cookie;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Base64;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.context.event.ApplicationEvents;
import org.springframework.test.context.event.RecordApplicationEvents;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import tools.jackson.databind.JsonNode;

/** AUTH-54, QA-05 : sessions du compte, listées et révoquées par lignée (ADR 0055, décision 8). */
@SealIntegrationTest
@RecordApplicationEvents
class SessionsIT {

    private static final String SESSIONS = "/api/v1/account/sessions";
    private static final String FIREFOX_LINUX =
            "Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0";

    @Autowired
    private MockMvc mvc;

    @Autowired
    private RecordingMailSender mail;

    @Autowired
    private MutableClock clock;

    @Autowired
    private JdbcClient jdbc;

    @Autowired
    private ApplicationEvents events;

    @AfterEach
    void reset() {
        mail.reset();
        clock.reset();
    }

    private Cookie login(TestAccount account, String userAgent) throws Exception {
        return AuthClient.sessionOf(mvc.perform(account.client
                        .unsafe(
                                post("/api/v1/auth/login"),
                                null,
                                Map.of("login", account.username, "password", AuthClient.PASSWORD))
                        .header("User-Agent", userAgent))
                .andExpect(status().isNoContent())
                .andReturn());
    }

    private List<JsonNode> list(TestAccount account, Cookie session) throws Exception {
        JsonNode body =
                AuthClient.body(mvc.perform(account.client.from(get(SESSIONS)).cookie(session))
                        .andExpect(status().isOk())
                        .andReturn());
        List<JsonNode> items = new ArrayList<>();
        body.get("items").forEach(items::add);
        return items;
    }

    private static JsonNode current(List<JsonNode> items) {
        return items.stream()
                .filter(item -> item.get("current").asBoolean())
                .findFirst()
                .orElseThrow();
    }

    private static JsonNode other(List<JsonNode> items) {
        return items.stream()
                .filter(item -> !item.get("current").asBoolean())
                .findFirst()
                .orElseThrow();
    }

    private ResultActions revoke(TestAccount account, Cookie session, String id) throws Exception {
        return mvc.perform(account.client.unsafe(delete(SESSIONS + "/" + id), session, null));
    }

    private ResultActions me(TestAccount account, Cookie session) throws Exception {
        return mvc.perform(account.client.from(get("/api/v1/auth/me")).cookie(session));
    }

    private static String cookieId(Cookie cookie) {
        return new String(Base64.getDecoder().decode(cookie.getValue()), StandardCharsets.UTF_8);
    }

    @Test
    @DisplayName("AUTH-54 : liste sans identifiant de cookie, triée par activité, navigateur, système et IP tronquée")
    void auth54ListWithoutCookieIds() throws Exception {
        TestAccount account = TestAccount.fresh(mvc, mail, "sess_list");
        Cookie firefox = login(account, FIREFOX_LINUX);

        List<JsonNode> items = list(account, account.session);

        assertThat(items).hasSize(2);
        JsonNode mine = current(items);
        JsonNode theirs = other(items);
        assertThat(items.getFirst()).isEqualTo(mine);
        assertThat(theirs.get("browser").asString()).isEqualTo("Firefox");
        assertThat(theirs.get("os").asString()).isEqualTo("Linux");
        assertThat(theirs.get("ip").asString()).matches("[0-9]+\\.[0-9]+\\.[0-9]+\\.x");
        assertThat(UUID.fromString(mine.get("id").asString())).isNotNull();
        assertThat(Instant.parse(theirs.get("createdAt").asString())).isBeforeOrEqualTo(clock.instant());
        assertThat(Instant.parse(theirs.get("lastActiveAt").asString())).isNotNull();
        String body = mvc.perform(account.client.from(get(SESSIONS)).cookie(account.session))
                .andReturn()
                .getResponse()
                .getContentAsString(StandardCharsets.UTF_8);
        assertThat(body).doesNotContain(cookieId(account.session)).doesNotContain(cookieId(firefox));
    }

    @Test
    @DisplayName("AUTH-54, ADR 0045 : la lignée et sa date d'origine survivent au renommage de la session")
    void auth54LineageSurvivesRenaming() throws Exception {
        TestAccount account = TestAccount.fresh(mvc, mail, "sess_mig");
        JsonNode before = current(list(account, account.session));

        Cookie renamed = AuthClient.sessionOf(mvc.perform(account.client.unsafe(
                        post("/api/v1/auth/reauth"), account.session, Map.of("password", AuthClient.PASSWORD)))
                .andExpect(status().isNoContent())
                .andReturn());

        JsonNode after = current(list(account, renamed));
        assertThat(after.get("id")).isEqualTo(before.get("id"));
        assertThat(after.get("createdAt")).isEqualTo(before.get("createdAt"));
    }

    @Test
    @DisplayName(
            "AUTH-54, TRN-12 : révoquer une autre session la ferme aussitôt (401) et annonce sa fin aux WebSockets")
    void auth54RevokingAnotherSessionClosesIt() throws Exception {
        TestAccount account = TestAccount.fresh(mvc, mail, "sess_rev");
        Cookie other = login(account, FIREFOX_LINUX);
        String otherId = other(list(account, account.session)).get("id").asString();

        revoke(account, account.session, otherId).andExpect(status().isNoContent());

        me(account, other).andExpect(status().isUnauthorized());
        me(account, account.session).andExpect(status().isOk());
        assertThat(list(account, account.session)).hasSize(1);
        assertThat(events.stream(SessionsEndedEvent.class))
                .anyMatch(event -> event.sessionIds().contains(cookieId(other)));
        assertThat(jdbc.sql("SELECT type FROM security_events WHERE user_id = :user AND type = 'SESSION_REVOKED'")
                        .param("user", account.id)
                        .query(String.class)
                        .list())
                .isNotEmpty();
    }

    @Test
    @DisplayName("AUTH-54 : scope=others ferme toutes les autres sessions et garde la courante")
    void auth54ScopeOthersKeepsTheCurrentSession() throws Exception {
        TestAccount account = TestAccount.fresh(mvc, mail, "sess_all");
        Cookie second = login(account, FIREFOX_LINUX);
        Cookie third = login(account, "curl/8.5.0");

        mvc.perform(account.client.unsafe(delete(SESSIONS).param("scope", "others"), account.session, null))
                .andExpect(status().isNoContent());

        me(account, second).andExpect(status().isUnauthorized());
        me(account, third).andExpect(status().isUnauthorized());
        assertThat(list(account, account.session))
                .hasSize(1)
                .allMatch(item -> item.get("current").asBoolean());
        mvc.perform(account.client.unsafe(delete(SESSIONS).param("scope", "toutes"), account.session, null))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"));
    }

    @Test
    @DisplayName("AUTH-54, QA-05 : 404 pour la lignée d'un autre compte ou inconnue, 403 pour la session courante")
    void auth54OtherAccountsLineageIsNotFound() throws Exception {
        TestAccount owner = TestAccount.fresh(mvc, mail, "sess_own");
        TestAccount attacker = TestAccount.fresh(mvc, mail, "sess_att");
        String ownerId = current(list(owner, owner.session)).get("id").asString();
        String attackerId = current(list(attacker, attacker.session)).get("id").asString();

        revoke(attacker, attacker.session, ownerId)
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("NOT_FOUND"));
        me(owner, owner.session).andExpect(status().isOk());
        revoke(attacker, attacker.session, UUID.randomUUID().toString())
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("NOT_FOUND"));
        // ADR 0055 (décision 8) : la lignée est inscrite sous le seul compte appelant ; celle du propriétaire ne l'est
        // pas sous le sien et sa session continue. La table est bornée par la limite de 15.2.
        assertThat(revokedLineages(attacker)).hasSize(2);
        assertThat(revokedLineages(owner)).isEmpty();
        me(owner, owner.session).andExpect(status().isOk());
        revoke(attacker, attacker.session, attackerId)
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));
        revoke(attacker, attacker.session, "pas-un-uuid")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"));
        me(owner, owner.session).andExpect(status().isOk());
        me(attacker, attacker.session).andExpect(status().isOk());
    }

    @Test
    @DisplayName("AUTH-54, ADR 0055 (point de vigilance 3) : une session d'une lignée révoquée est refusée (401), même"
            + " écrite après la révocation")
    void auth54RevokedLineageIsRefusedEvenIfWrittenLater() throws Exception {
        TestAccount account = TestAccount.fresh(mvc, mail, "sess_race");
        Cookie other = login(account, FIREFOX_LINUX);
        String otherId = other(list(account, account.session)).get("id").asString();

        // Une migration en cours écrit sa nouvelle session après la révocation : la lignée, elle, est déjà inscrite.
        jdbc.sql("INSERT INTO revoked_session_lineages (lineage_id, user_id, revoked_at) VALUES (:l, :u, now())")
                .param("l", UUID.fromString(otherId))
                .param("u", account.id)
                .update();

        me(account, other).andExpect(status().isUnauthorized());
        me(account, account.session).andExpect(status().isOk());
    }

    @Test
    @DisplayName(
            "AUTH-54, ADR 0055 (décision 8) : une session révoquée en pleine migration est refusée une fois réécrite")
    void auth54RevocationDuringMigrationStillRefusesTheSession() throws Exception {
        TestAccount account = TestAccount.fresh(mvc, mail, "sess_mig");
        Cookie other = login(account, FIREFOX_LINUX);
        String otherId = other(list(account, account.session)).get("id").asString();

        // La migration a supprimé l'ancienne ligne et n'a pas encore écrit la nouvelle : la session n'est plus listée.
        jdbc.sql("UPDATE SPRING_SESSION SET PRINCIPAL_NAME = NULL WHERE SESSION_ID = :id")
                .param("id", cookieId(other))
                .update();
        revoke(account, account.session, otherId).andExpect(status().isNotFound());
        assertThat(revokedLineages(account)).containsExactly(UUID.fromString(otherId));

        // La nouvelle ligne est écrite en fin de requête : la lignée inscrite la refuse.
        jdbc.sql("UPDATE SPRING_SESSION SET PRINCIPAL_NAME = :user WHERE SESSION_ID = :id")
                .param("user", account.id.toString())
                .param("id", cookieId(other))
                .update();
        me(account, other).andExpect(status().isUnauthorized());
        me(account, account.session).andExpect(status().isOk());
    }

    @Test
    @DisplayName("AUTH-54, 15.2 (ADR 0055) : 20 révocations par 15 minutes ; la 21e répond 429 RATE_LIMITED")
    void auth54RevocationsAreRateLimited() throws Exception {
        TestAccount account = TestAccount.fresh(mvc, mail, "sess_lim");
        for (int i = 0; i < 20; i++) {
            revoke(account, account.session, UUID.randomUUID().toString()).andExpect(status().isNotFound());
        }
        revoke(account, account.session, UUID.randomUUID().toString())
                .andExpect(status().isTooManyRequests())
                .andExpect(header().exists("Retry-After"))
                .andExpect(jsonPath("$.code").value("RATE_LIMITED"));
        assertThat(revokedLineages(account)).hasSize(20);
    }

    @Test
    @DisplayName(
            "AUTH-53, AUTH-54 : la déconnexion inscrit sa lignée ; une révocation purge les lignées de plus de 12 h")
    void auth53LogoutRecordsItsLineage() throws Exception {
        TestAccount account = TestAccount.fresh(mvc, mail, "sess_out");
        Cookie other = login(account, FIREFOX_LINUX);
        String otherId = other(list(account, account.session)).get("id").asString();

        mvc.perform(account.client.unsafe(post("/api/v1/auth/logout"), other, null))
                .andExpect(status().isNoContent());
        assertThat(revokedLineages(account)).containsExactly(UUID.fromString(otherId));

        // Une lignée inscrite il y a 13 heures ne protège plus rien (AUTH-52) : la révocation suivante la purge.
        UUID old = UUID.randomUUID();
        jdbc.sql("INSERT INTO revoked_session_lineages (lineage_id, user_id, revoked_at)"
                        + " VALUES (:l, :u, now() - interval '13 hours')")
                .param("l", old)
                .param("u", account.id)
                .update();
        login(account, FIREFOX_LINUX);
        revoke(
                        account,
                        account.session,
                        other(list(account, account.session)).get("id").asString())
                .andExpect(status().isNoContent());
        assertThat(revokedLineages(account)).doesNotContain(old).contains(UUID.fromString(otherId));
    }

    private List<UUID> revokedLineages(TestAccount account) {
        return jdbc.sql("SELECT lineage_id FROM revoked_session_lineages WHERE user_id = :user")
                .param("user", account.id)
                .query(UUID.class)
                .list();
    }

    @Test
    @DisplayName("QA-05 : sans session 401, sans jeton CSRF 403, en session restreinte 403")
    void qa05AccessIsChecked() throws Exception {
        AuthClient client = new AuthClient(mvc, mail);
        Cookie restricted =
                client.register("sess_restreint@exemple.ca", "sess_restreint").session();
        TestAccount account = TestAccount.fresh(mvc, mail, "sess_csrf");
        String id = UUID.randomUUID().toString();

        mvc.perform(client.from(get(SESSIONS))).andExpect(status().isUnauthorized());
        mvc.perform(client.unsafe(delete(SESSIONS + "/" + id), null, null)).andExpect(status().isUnauthorized());
        mvc.perform(client.from(delete(SESSIONS + "/" + id)).cookie(account.session))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));
        mvc.perform(client.from(delete(SESSIONS).param("scope", "others")).cookie(account.session))
                .andExpect(status().isForbidden());
        mvc.perform(client.from(get(SESSIONS)).cookie(restricted))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));
        me(account, account.session).andExpect(status().isOk());
    }
}

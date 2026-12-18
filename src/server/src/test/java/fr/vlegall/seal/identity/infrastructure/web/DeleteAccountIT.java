package fr.vlegall.seal.identity.infrastructure.web;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import fr.vlegall.seal.authentication.domain.model.ExternalIdentity;
import fr.vlegall.seal.authentication.domain.model.OAuthProvider;
import fr.vlegall.seal.authentication.domain.port.out.OAuthIdentityRepository;
import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.support.AuthClient;
import fr.vlegall.seal.support.MutableClock;
import fr.vlegall.seal.support.Race;
import fr.vlegall.seal.support.RecordingMailSender;
import fr.vlegall.seal.support.SealServerTest;
import fr.vlegall.seal.support.TestAccount;
import fr.vlegall.seal.support.TestMessages;
import fr.vlegall.seal.support.TestRelations;
import fr.vlegall.seal.support.TestWebSocketClient;
import fr.vlegall.seal.support.TotpAccount;
import jakarta.servlet.http.Cookie;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Base64;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.ResultActions;
import tools.jackson.databind.JsonNode;

/** ACC-07, QA-05 : suppression du compte (ADR 0055, décisions 9 et 10). */
@SealServerTest
class DeleteAccountIT {

    private static final String ACCOUNT = "/api/v1/account";

    @LocalServerPort
    private int port;

    @Autowired
    private MockMvc mvc;

    @Autowired
    private RecordingMailSender mail;

    @Autowired
    private MutableClock clock;

    @Autowired
    private JdbcClient jdbc;

    @Autowired
    private OAuthIdentityRepository identities;

    @AfterEach
    void reset() {
        mail.reset();
        clock.reset();
    }

    private ResultActions deleteAccount(TestAccount account, Cookie session, String username) throws Exception {
        return mvc.perform(account.client.unsafe(delete(ACCOUNT), session, Map.of("username", username)));
    }

    /** Une autre session du compte, ouverte par mot de passe. */
    private Cookie login(TestAccount account) throws Exception {
        return AuthClient.sessionOf(mvc.perform(account.client.unsafe(
                        post("/api/v1/auth/login"),
                        null,
                        Map.of("login", account.username, "password", AuthClient.PASSWORD)))
                .andExpect(status().isNoContent())
                .andReturn());
    }

    private long count(String sql, UUID user) {
        return jdbc.sql(sql).param("user", user).query(Long.class).single();
    }

    private String accountStatus(UUID user) {
        return jdbc.sql("SELECT status FROM users WHERE id = :user")
                .param("user", user)
                .query(String.class)
                .single();
    }

    @Test
    @DisplayName("ACC-07 : un identifiant ressaisi faux répond 400 VALIDATION_FAILED, sans rien effacer")
    void acc07WrongUsernameIsRefused() throws Exception {
        TestAccount account = TestAccount.fresh(mvc, mail, "del_wrong");

        deleteAccount(account, account.session, account.username + "x")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"));
        deleteAccount(account, account.session, "")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"));

        assertThat(accountStatus(account.id)).isEqualTo("ACTIVE");
        mvc.perform(account.safe(get("/api/v1/auth/me"))).andExpect(status().isOk());
    }

    @Test
    @DisplayName("ACC-07, AUTH-55 : hors du mode sudo, 403 REAUTH_REQUIRED, sans rien effacer")
    void acc07OutsideSudoIsRefused() throws Exception {
        TestAccount account = TestAccount.fresh(mvc, mail, "del_sudo");
        clock.advance(Duration.ofMinutes(11));

        deleteAccount(account, account.session, account.username)
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("REAUTH_REQUIRED"));

        assertThat(accountStatus(account.id)).isEqualTo("ACTIVE");
    }

    @Test
    @DisplayName(
            "ACC-07, ADR 0055 (point de vigilance 4) : membre actif d'un groupe → 409 STALE_GROUP_STATE, rien d'effacé")
    void acc07ActiveGroupMemberIsRefused() throws Exception {
        TestAccount account = TestAccount.fresh(mvc, mail, "del_group");
        UUID admin = TestRelations.activeUser(jdbc);
        TestRelations.befriend(jdbc, account.id, admin);
        TestRelations.group(jdbc, admin, account.id);

        deleteAccount(account, account.session, account.username)
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("STALE_GROUP_STATE"));

        assertThat(accountStatus(account.id)).isEqualTo("ACTIVE");
        assertThat(count("SELECT count(*) FROM user_credentials WHERE user_id = :user", account.id))
                .isOne();
        assertThat(count("SELECT count(*) FROM friendships WHERE :user IN (user_low, user_high)", account.id))
                .isOne();
    }

    @Test
    @DisplayName("ACC-07 : tout est effacé, le certificat révoqué au motif 5 et listé dans la CRL, la session close")
    void acc07EverythingIsErased() throws Exception {
        TotpAccount totp = TotpAccount.enable(mvc, TestAccount.fresh(mvc, mail, "del_all"), clock);
        TestAccount account = totp.account();
        UUID friend = TestRelations.activeUser(jdbc);
        TestRelations.befriend(jdbc, account.id, friend);
        jdbc.sql("INSERT INTO friend_requests (sender_id, receiver_id, status) VALUES (:a, :b, 'PENDING')")
                .param("a", TestRelations.activeUser(jdbc))
                .param("b", account.id)
                .update();
        jdbc.sql("INSERT INTO blocks (blocker_id, blocked_id) VALUES (:a, :b)")
                .param("a", account.id)
                .param("b", TestRelations.activeUser(jdbc))
                .update();
        // ACC-07, ADR 0056 (décision 19) : préférences et confidentialité partent avec le compte.
        jdbc.sql(
                        "INSERT INTO user_settings (user_id, invitation_policy, read_receipts) VALUES (:user, 'NOBODY', false)")
                .param("user", account.id)
                .update();
        byte[] serial = TestMessages.certify(jdbc, account.id);
        TestMessages.subkey(jdbc, account.id, serial);
        identities.link(
                new UserId(account.id),
                ExternalIdentity.of(OAuthProvider.GOOGLE, "1" + System.nanoTime(), "g@gmail.com", true, "Nom"),
                Instant.now());

        MvcResult result = deleteAccount(account, totp.session(), account.username.toUpperCase(Locale.ROOT))
                .andExpect(status().isNoContent())
                .andReturn();

        Cookie expired = result.getResponse().getCookie(AuthClient.SESSION_COOKIE);
        assertThat(expired).isNotNull();
        assertThat(expired.getMaxAge()).isZero();
        assertThat(accountStatus(account.id)).isEqualTo("DELETED");
        assertThat(jdbc.sql("SELECT email IS NULL AND deleted_at IS NOT NULL FROM users WHERE id = :user")
                        .param("user", account.id)
                        .query(Boolean.class)
                        .single())
                .isTrue();
        for (String table : List.of(
                "user_credentials",
                "oauth_identities",
                "password_reset_tokens",
                "totp_factors",
                "recovery_codes",
                "subkeys",
                "key_vaults",
                "key_challenges",
                "email_codes",
                "user_settings")) {
            assertThat(count("SELECT count(*) FROM " + table + " WHERE user_id = :user", account.id))
                    .as(table)
                    .isZero();
        }
        assertThat(count("SELECT count(*) FROM friendships WHERE :user IN (user_low, user_high)", account.id))
                .isZero();
        assertThat(count("SELECT count(*) FROM friend_requests WHERE :user IN (sender_id, receiver_id)", account.id))
                .isZero();
        assertThat(count("SELECT count(*) FROM blocks WHERE :user IN (blocker_id, blocked_id)", account.id))
                .isZero();
        assertThat(jdbc.sql("SELECT revocation_reason FROM identity_certificates WHERE serial = :serial")
                        .param("serial", serial)
                        .query(Integer.class)
                        .single())
                .isEqualTo(5);
        TestAccount reader = TestAccount.fresh(mvc, mail, "del_crl");
        JsonNode crl = AuthClient.body(mvc.perform(reader.safe(get("/api/v1/pki/crl")))
                .andExpect(status().isOk())
                .andReturn());
        String encoded = Base64.getUrlEncoder().withoutPadding().encodeToString(serial);
        List<Integer> reasons = new ArrayList<>();
        crl.get("revoked").forEach(entry -> {
            if (entry.get("serial").asString().equals(encoded)) {
                reasons.add(entry.get("reason").asInt());
            }
        });
        assertThat(reasons).containsExactly(5);
        assertThat(count(
                        "SELECT count(*) FROM security_events WHERE user_id = :user AND type = 'ACCOUNT_DELETED'",
                        account.id))
                .isOne();
        mvc.perform(account.client.from(get("/api/v1/auth/me")).cookie(totp.session()))
                .andExpect(status().isUnauthorized());
        mvc.perform(account.client.unsafe(
                        post("/api/v1/auth/login"),
                        null,
                        Map.of("login", account.username, "password", AuthClient.PASSWORD)))
                .andExpect(status().isUnauthorized());
    }

    @Test
    @DisplayName(
            "SEC-24, ACC-07, ADR 0057 (décision 14) : ni l'adresse ni le nom affiché du compte supprimé ne restent en"
                    + " base ; l'identifiant, réservé, reste")
    void sec24PersonalDataLeavesTheDatabase() throws Exception {
        TestAccount account = TestAccount.fresh(mvc, mail, "del_pii");
        String email = account.username + "@exemple.ca";
        // Un nom qui n'est ni dans l'identifiant ni dans l'adresse : le retrouver, c'est le retrouver lui.
        String displayName = "Ondine Q" + UUID.randomUUID().toString().substring(0, 8);
        mvc.perform(account.unsafe(patch(ACCOUNT + "/profile"), Map.of("displayName", displayName)))
                .andExpect(status().isOk());
        TestRelations.befriend(jdbc, account.id, TestRelations.activeUser(jdbc));
        jdbc.sql("INSERT INTO friend_requests (sender_id, receiver_id, status) VALUES (:a, :b, 'PENDING')")
                .param("a", account.id)
                .param("b", TestRelations.activeUser(jdbc))
                .update();
        identities.link(
                new UserId(account.id),
                ExternalIdentity.of(OAuthProvider.GITHUB, "2" + System.nanoTime(), email, true, displayName),
                Instant.now());
        // Le scan doit trouver les deux données avant la suppression, sans quoi son silence ne prouverait rien.
        assertThat(columnsContaining(displayName))
                .as("nom affiché, avant la suppression")
                .isNotEmpty();
        assertThat(columnsContaining(email)).as("adresse, avant la suppression").isNotEmpty();

        deleteAccount(account, account.session, account.username).andExpect(status().isNoContent());

        assertThat(columnsContaining(displayName)).as("nom affiché").isEmpty();
        assertThat(columnsContaining(email)).as("adresse").isEmpty();
        assertThat(jdbc.sql("SELECT username FROM users WHERE id = :user")
                        .param("user", account.id)
                        .query(String.class)
                        .single())
                .isEqualTo(account.username);
    }

    /**
     * SEC-24 : les colonnes de la base (texte, JSON ou octets) qui contiennent ce texte, sans tenir compte de la casse
     * pour le texte et le JSON ; dans les octets, tel quel ou en minuscules (UTF-8). {@code strpos} plutôt que
     * {@code LIKE} : un {@code _} de l'aiguille n'y est pas un joker.
     */
    private List<String> columnsContaining(String needle) {
        List<String> found = new ArrayList<>();
        jdbc.sql("""
                        SELECT table_name, column_name, data_type FROM information_schema.columns
                        WHERE table_schema = 'public'
                          AND data_type IN ('text', 'character varying', 'character', 'USER-DEFINED', 'json', 'jsonb',
                                            'bytea')
                        """)
                .query((row, index) -> List.of(row.getString(1), row.getString(2), row.getString(3)))
                .list()
                .forEach(column -> {
                    String target = '"' + column.get(0) + "\".\"" + column.get(1) + '"';
                    String test = column.get(2).equals("bytea")
                            ? ("position(convert_to(:needle, 'UTF8') IN %1$s) > 0"
                                            + " OR position(convert_to(lower(:needle), 'UTF8') IN %1$s) > 0")
                                    .formatted(target)
                            : "strpos(lower(%s::text), lower(:needle)) > 0".formatted(target);
                    long rows = jdbc.sql("SELECT count(*) FROM \"%s\" WHERE %s".formatted(column.get(0), test))
                            .param("needle", needle)
                            .query(Long.class)
                            .single();
                    if (rows > 0) {
                        found.add(column.get(0) + "." + column.get(1));
                    }
                });
        return found;
    }

    @Test
    @DisplayName("ACC-07 : les autres sessions du compte sont supprimées avec lui, puis refusées (401)")
    void acc07OtherSessionsAreDeleted() throws Exception {
        TestAccount account = TestAccount.fresh(mvc, mail, "del_other");
        Cookie other = login(account);

        deleteAccount(account, account.session, account.username).andExpect(status().isNoContent());

        assertThat(jdbc.sql("SELECT count(*) FROM SPRING_SESSION WHERE PRINCIPAL_NAME = :user")
                        .param("user", account.id.toString())
                        .query(Long.class)
                        .single())
                .isZero();
        mvc.perform(account.client.from(get("/api/v1/auth/me")).cookie(other)).andExpect(status().isUnauthorized());
    }

    @Test
    @DisplayName("ACC-07, ADR 0055 (décision 14) : une session qui a échappé à la suppression est refusée (401)")
    void acc07SessionThatEscapedDeletionIsRefused() throws Exception {
        TestAccount account = TestAccount.fresh(mvc, mail, "del_escape");
        jdbc.sql("UPDATE users SET status = 'DELETED', deleted_at = now() WHERE id = :user")
                .param("user", account.id)
                .update();

        mvc.perform(account.client.from(get("/api/v1/auth/me")).cookie(account.session))
                .andExpect(status().isUnauthorized());
        mvc.perform(account.client.from(get("/api/v1/friends")).cookie(account.session))
                .andExpect(status().isUnauthorized());
    }

    @Test
    @DisplayName("ACC-07 : l'identifiant reste réservé, l'adresse est libérée")
    void acc07UsernameStaysReservedEmailIsFreed() throws Exception {
        TestAccount account = TestAccount.fresh(mvc, mail, "del_name");
        String email = account.username + "@exemple.ca";
        deleteAccount(account, account.session, account.username).andExpect(status().isNoContent());

        AuthClient client = new AuthClient(mvc, mail);
        mvc.perform(client.unsafe(
                        post("/api/v1/auth/register"), null, AuthClient.registration(email, account.username)))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("USERNAME_TAKEN"));
        client.register(email, TestAccount.name("del_new"));
    }

    @Test
    @DisplayName("ACC-07, TRN-12 : les WebSockets du compte se ferment en 4401")
    void acc07WebSocketsClose() throws Exception {
        TestAccount account = TestAccount.fresh(mvc, mail, "del_ws");
        TestWebSocketClient.Connection connection =
                new TestWebSocketClient(port).connect(account.session, TestWebSocketClient.ORIGIN);

        deleteAccount(account, account.session, account.username).andExpect(status().isNoContent());

        assertThat(connection.closeCode(Duration.ofSeconds(5))).isEqualTo(4401);
    }

    @Test
    @DisplayName(
            "ACC-07, ADR 0055 (décision 9), ADR 0061 (décision 8) : l'ami ne voit plus le compte ; la directe reste"
                    + " listée et garde le membre, deleted: true")
    void acc07FriendNoLongerSeesTheAccount() throws Exception {
        TestAccount account = TestAccount.fresh(mvc, mail, "del_seen");
        TestAccount friend = TestAccount.fresh(mvc, mail, "del_friend");
        TestRelations.befriend(jdbc, account.id, friend.id);
        UUID direct = TestRelations.direct(jdbc, account.id, friend.id);

        deleteAccount(account, account.session, account.username).andExpect(status().isNoContent());

        mvc.perform(friend.safe(get("/api/v1/friends")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items.length()").value(0));
        mvc.perform(friend.safe(get("/api/v1/conversations")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items.length()").value(1))
                .andExpect(jsonPath("$.items[0].id").value(direct.toString()))
                .andExpect(jsonPath("$.items[0].members[?(@.userId == '" + account.id + "')].deleted")
                        .value(true));
        mvc.perform(friend.safe(get("/api/v1/conversations/" + direct)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.members.length()").value(2))
                .andExpect(jsonPath("$.members[?(@.userId == '" + account.id + "')].deleted")
                        .value(true))
                .andExpect(jsonPath("$.members[?(@.userId == '" + account.id + "')].displayName")
                        .value(org.hamcrest.Matchers.contains((Object) null)))
                .andExpect(jsonPath("$.members[?(@.userId == '" + friend.id + "')].deleted")
                        .value(false));
    }

    @Test
    @DisplayName(
            "ACC-07, ADR 0055 (décision 14) : dans un groupe, la période d'un ancien membre supprimé porte deleted")
    void acc07DeletedFormerMemberIsMarkedInMemberships() throws Exception {
        TestAccount account = TestAccount.fresh(mvc, mail, "del_former");
        TestAccount admin = TestAccount.fresh(mvc, mail, "del_admin");
        TestRelations.befriend(jdbc, account.id, admin.id);
        UUID group = TestRelations.group(jdbc, admin.id, account.id);
        jdbc.sql("UPDATE conversations SET last_server_seq = 3 WHERE id = ?")
                .param(group)
                .update();
        TestRelations.leave(jdbc, group, account.id);

        deleteAccount(account, account.session, account.username).andExpect(status().isNoContent());

        mvc.perform(admin.safe(get("/api/v1/conversations/" + group)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.memberships[?(@.userId == '" + account.id + "')].deleted")
                        .value(true))
                .andExpect(jsonPath("$.memberships[?(@.userId == '" + admin.id + "')].deleted")
                        .value(false));
    }

    @Test
    @DisplayName("ACC-07, ADR 0037 : une acceptation concurrente d'invitation n'interbloque pas et ne survit pas")
    void acc07ConcurrentAcceptanceDoesNotDeadlock() throws Exception {
        for (int round = 0; round < 4; round++) {
            TestAccount account = TestAccount.fresh(mvc, mail, "del_race");
            TestAccount receiver = TestAccount.fresh(mvc, mail, "del_rcv");
            UUID request = jdbc.sql("INSERT INTO friend_requests (sender_id, receiver_id, status)"
                            + " VALUES (:a, :b, 'PENDING') RETURNING id")
                    .param("a", account.id)
                    .param("b", receiver.id)
                    .query(UUID.class)
                    .single();
            var deletion =
                    account.client.unsafe(delete(ACCOUNT), account.session, Map.of("username", account.username));
            var acceptance = receiver.unsafe(post("/api/v1/friend-requests/" + request + "/accept"), null);

            List<Integer> statuses = Race.run(
                    2,
                    index -> mvc.perform(index == 0 ? deletion : acceptance)
                            .andReturn()
                            .getResponse()
                            .getStatus());

            assertThat(statuses.get(0)).isEqualTo(204);
            assertThat(statuses.get(1)).isIn(204, 404, 409);
            assertThat(count("SELECT count(*) FROM friendships WHERE :user IN (user_low, user_high)", account.id))
                    .isZero();
        }
    }

    @Test
    @DisplayName("QA-05 : sans session 401, sans jeton CSRF 403, en session restreinte 403, champ inconnu 400")
    void qa05AccessIsChecked() throws Exception {
        AuthClient client = new AuthClient(mvc, mail);
        Cookie restricted =
                client.register("del_restreint@exemple.ca", "del_restreint").session();
        TestAccount account = TestAccount.fresh(mvc, mail, "del_csrf");

        mvc.perform(client.unsafe(delete(ACCOUNT), null, Map.of("username", "x")))
                .andExpect(status().isUnauthorized());
        mvc.perform(client.from(delete(ACCOUNT)).cookie(account.session))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));
        mvc.perform(client.unsafe(delete(ACCOUNT), restricted, Map.of("username", "del_restreint")))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));
        deleteAccount(account, account.session, account.username).andReturn();
        assertThat(accountStatus(account.id)).isEqualTo("DELETED");
        TestAccount other = TestAccount.fresh(mvc, mail, "del_extra");
        mvc.perform(other.unsafe(delete(ACCOUNT), Map.of("username", other.username, "extra", true)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"));
        mvc.perform(other.unsafe(delete(ACCOUNT), Map.of("username", "x".repeat(65))))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"));
        assertThat(accountStatus(other.id)).isEqualTo("ACTIVE");
    }
}

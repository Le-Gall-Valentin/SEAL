package fr.vlegall.seal.mfa.infrastructure.web;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.mfa.application.port.in.VerifySecondFactorUseCase;
import fr.vlegall.seal.support.AuthClient;
import fr.vlegall.seal.support.MutableClock;
import fr.vlegall.seal.support.RecordingMailSender;
import fr.vlegall.seal.support.SealIntegrationTest;
import fr.vlegall.seal.support.TestAccount;
import fr.vlegall.seal.support.TotpCodes;
import jakarta.servlet.http.Cookie;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import tools.jackson.databind.JsonNode;

/** AUTH-40 à AUTH-44, QA-05 : activation, désactivation et codes de secours du TOTP (ADR 0055). */
@SealIntegrationTest
class TotpIT {

    private static final String SETUP = "/api/v1/account/totp/setup";
    private static final String ENABLE = "/api/v1/account/totp/enable";
    private static final String DISABLE = "/api/v1/account/totp/disable";
    private static final String RECOVERY = "/api/v1/account/totp/recovery-codes";

    @Autowired
    private MockMvc mvc;

    @Autowired
    private RecordingMailSender mail;

    @Autowired
    private MutableClock clock;

    @Autowired
    private JdbcClient jdbc;

    @Autowired
    private VerifySecondFactorUseCase secondFactor;

    @AfterEach
    void reset() {
        mail.reset();
        clock.reset();
    }

    /** Session courante de chaque compte : l'activation la renomme (AUTH-23, ADR 0055). */
    private final Map<UUID, Cookie> sessions = new HashMap<>();

    private ResultActions call(TestAccount account, String path, Map<String, ?> body) throws Exception {
        Cookie session = sessions.getOrDefault(account.id, account.session);
        ResultActions actions = mvc.perform(account.client.unsafe(post(path), session, body));
        Cookie renewed = actions.andReturn().getResponse().getCookie(AuthClient.SESSION_COOKIE);
        if (renewed != null && renewed.getMaxAge() != 0) {
            sessions.put(account.id, renewed);
        }
        return actions;
    }

    private static Map<String, String> code(String code) {
        return Map.of("code", code);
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

    /** Secret base32 rendu par {@code setup}. */
    private String setUp(TestAccount account) throws Exception {
        JsonNode body = AuthClient.body(
                call(account, SETUP, null).andExpect(status().isOk()).andReturn());
        String secret = body.get("secret").asString();
        assertThat(secret).matches("[A-Z2-7]{32}");
        assertThat(body.get("uri").asString())
                .isEqualTo("otpauth://totp/SEAL:" + account.username + "?secret=" + secret
                        + "&issuer=SEAL&algorithm=SHA1&digits=6&period=30");
        return secret;
    }

    /** TOTP activé ; rend les 10 codes de secours. */
    private List<String> enable(TestAccount account, String secret) throws Exception {
        JsonNode body = AuthClient.body(call(account, ENABLE, code(TotpCodes.at(secret, clock.instant(), 0)))
                .andExpect(status().isOk())
                .andReturn());
        return codes(body);
    }

    private static List<String> codes(JsonNode body) {
        List<String> codes = new ArrayList<>();
        body.get("recoveryCodes").forEach(node -> codes.add(node.asString()));
        assertThat(codes).hasSize(10).allMatch(c -> c.matches("[A-Z2-7]{4}(-[A-Z2-7]{4}){3}"));
        return codes;
    }

    private boolean enabled(TestAccount account) {
        return jdbc.sql("SELECT count(*) FROM totp_factors WHERE user_id = :user AND enabled_at IS NOT NULL")
                        .param("user", account.id)
                        .query(Long.class)
                        .single()
                == 1;
    }

    private List<String> events(TestAccount account) {
        return jdbc.sql("SELECT type || ' ' || details::text FROM security_events WHERE user_id = :user ORDER BY id")
                .param("user", account.id)
                .query(String.class)
                .list();
    }

    @Test
    @DisplayName(
            "AUTH-40, AUTH-44 : setup rend un secret de 160 bits et son URI ; enable par un code valide rend 10 codes")
    void auth40SetupThenEnable() throws Exception {
        TestAccount account = TestAccount.fresh(mvc, mail, "totp_on");

        String secret = setUp(account);
        assertThat(TotpCodes.decode(secret)).hasSize(20);
        assertThat(enabled(account)).isFalse();
        enable(account, secret);

        assertThat(enabled(account)).isTrue();
        assertThat(events(account)).anyMatch(event -> event.startsWith("TOTP_ENABLED"));
    }

    @Test
    @DisplayName("AUTH-44 : activation sans code valide refusée (422 INVALID_CODE) ; sans setup, 422 CODE_EXPIRED")
    void auth44EnableNeedsAValidCode() throws Exception {
        TestAccount account = TestAccount.fresh(mvc, mail, "totp_bad");
        call(account, ENABLE, code("123456"))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.code").value("CODE_EXPIRED"));
        String secret = setUp(account);

        String wrong = TotpCodes.at(secret, clock.instant(), 5);
        call(account, ENABLE, code(wrong))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.code").value("INVALID_CODE"));
        call(account, ENABLE, code("abcdef"))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.code").value("INVALID_CODE"));

        assertThat(enabled(account)).isFalse();
    }

    @Test
    @DisplayName("AUTH-41 : secret absent de toute réponse après enable ; chiffré au repos, lié au compte")
    void auth41SecretNeverReturnedAfterEnable() throws Exception {
        TestAccount account = TestAccount.fresh(mvc, mail, "totp_sec");
        String secret = setUp(account);

        String enableBody = call(account, ENABLE, code(TotpCodes.at(secret, clock.instant(), 0)))
                .andExpect(status().isOk())
                .andReturn()
                .getResponse()
                .getContentAsString(StandardCharsets.UTF_8);
        assertThat(enableBody).doesNotContain(secret);
        call(account, SETUP, null)
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));
        // AUTH-44 : un TOTP déjà actif ne se réactive pas, même avec un code valide.
        call(account, ENABLE, code(TotpCodes.at(secret, clock.instant(), 1)))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));
        String recoveryBody = call(account, RECOVERY, null)
                .andExpect(status().isOk())
                .andReturn()
                .getResponse()
                .getContentAsString(StandardCharsets.UTF_8);
        assertThat(recoveryBody).doesNotContain(secret);

        byte[] stored = jdbc.sql("SELECT secret_enc FROM totp_factors WHERE user_id = :user")
                .param("user", account.id)
                .query(byte[].class)
                .single();
        assertThat(stored).hasSize(12 + 20 + 16);
        assertThat(new String(stored, StandardCharsets.ISO_8859_1))
                .doesNotContain(new String(TotpCodes.decode(secret), StandardCharsets.ISO_8859_1));
        assertThat(String.join("\n", events(account))).doesNotContain(secret);
    }

    @Test
    @DisplayName("AUTH-41 : un secret recopié sur un autre compte ne s'ouvre pas (AAD du propriétaire)")
    void auth41SecretCopiedToAnotherAccountFailsClosed() throws Exception {
        TestAccount victim = TestAccount.fresh(mvc, mail, "totp_vic");
        TestAccount attacker = TestAccount.fresh(mvc, mail, "totp_att");
        String victimSecret = setUp(victim);
        enable(victim, victimSecret);
        setUp(attacker);

        copySecret(victim, attacker);

        // Secret en attente : l'activation refuse le code de la victime.
        call(attacker, ENABLE, code(TotpCodes.at(victimSecret, clock.instant(), 0)))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.code").value("INVALID_CODE"));

        // TOTP actif : seule l'AAD, liée au compte, fait échouer la vérification du code de la victime.
        TestAccount active = TestAccount.fresh(mvc, mail, "totp_att2");
        enable(active, setUp(active));
        copySecret(victim, active);
        assertThat(secondFactor.verify(new UserId(active.id), TotpCodes.at(victimSecret, clock.instant(), 1)))
                .isFalse();
    }

    private void copySecret(TestAccount from, TestAccount to) {
        jdbc.sql("UPDATE totp_factors SET secret_enc = (SELECT secret_enc FROM totp_factors WHERE user_id = :from)"
                        + " WHERE user_id = :to")
                .param("from", from.id)
                .param("to", to.id)
                .update();
    }

    @Test
    @DisplayName("AUTH-42 : même pas refusé, 6e essai 429 ; la limite se recharge en 5 minutes")
    void auth42ReplayAndAttemptLimit() throws Exception {
        TestAccount account = TestAccount.fresh(mvc, mail, "totp_lim");
        String secret = setUp(account);
        String used = TotpCodes.at(secret, clock.instant(), 0);
        call(account, ENABLE, code(used)).andExpect(status().isOk());

        call(account, DISABLE, code(used))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.code").value("INVALID_CODE"));
        for (int attempt = 3; attempt <= 5; attempt++) {
            call(account, DISABLE, code("000000")).andExpect(status().isUnprocessableContent());
        }
        call(account, DISABLE, code(TotpCodes.at(secret, clock.instant(), 1)))
                .andExpect(status().isTooManyRequests())
                .andExpect(jsonPath("$.code").value("RATE_LIMITED"));
        assertThat(enabled(account)).isTrue();

        clock.advance(Duration.ofMinutes(5));
        call(account, DISABLE, code(TotpCodes.at(secret, clock.instant(), 0))).andExpect(status().isNoContent());
        assertThat(enabled(account)).isFalse();
        assertThat(events(account)).anyMatch(event -> event.startsWith("TOTP_DISABLED"));
    }

    @Test
    @DisplayName("AUTH-43 : code de secours à usage unique, régénération qui invalide les anciens")
    void auth43RecoveryCodesAreSingleUseAndRegenerable() throws Exception {
        TestAccount account = TestAccount.fresh(mvc, mail, "totp_rec");
        UserId user = new UserId(account.id);
        List<String> first = enable(account, setUp(account));

        assertThat(secondFactor.verify(user, first.get(0).toLowerCase())).isTrue();
        assertThat(secondFactor.verify(user, first.get(0))).isFalse();

        List<String> second = codes(AuthClient.body(
                call(account, RECOVERY, null).andExpect(status().isOk()).andReturn()));
        assertThat(second).doesNotContainAnyElementsOf(first);
        assertThat(events(account)).anyMatch(event -> event.startsWith("RECOVERY_CODES_REGENERATED"));
        call(account, DISABLE, code(first.get(1)))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.code").value("INVALID_CODE"));

        call(account, DISABLE, code(second.get(0))).andExpect(status().isNoContent());
        assertThat(enabled(account)).isFalse();
        assertThat(jdbc.sql("SELECT count(*) FROM recovery_codes WHERE user_id = :user")
                        .param("user", account.id)
                        .query(Long.class)
                        .single())
                .isZero();
        assertThat(secondFactor.verify(user, second.get(1))).isFalse();
    }

    @Test
    @DisplayName("AUTH-44, AUTH-55 : hors sudo, setup, désactivation et régénération répondent 403 REAUTH_REQUIRED")
    void auth44DisableOutsideSudoIsRefused() throws Exception {
        TestAccount account = TestAccount.fresh(mvc, mail, "totp_sudo");
        String secret = setUp(account);
        enable(account, secret);
        clock.advance(Duration.ofMinutes(11));

        call(account, DISABLE, code(TotpCodes.at(secret, clock.instant(), 0)))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("REAUTH_REQUIRED"));
        call(account, RECOVERY, null)
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("REAUTH_REQUIRED"));
        call(account, SETUP, null)
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("REAUTH_REQUIRED"));
        assertThat(enabled(account)).isTrue();
    }

    @Test
    @DisplayName("AUTH-44 : sans TOTP actif, désactivation et régénération répondent 403 FORBIDDEN")
    void auth44WithoutTotpDisableIsForbidden() throws Exception {
        TestAccount account = TestAccount.fresh(mvc, mail, "totp_none");

        call(account, DISABLE, code("123456"))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));
        call(account, RECOVERY, null)
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));
        assertThat(secondFactor.verify(new UserId(account.id), "123456")).isFalse();
    }

    @Test
    @DisplayName("AUTH-40 : un nouveau setup remplace le secret en attente ; l'ancien ne permet plus d'activer")
    void auth40NewSetupReplacesThePendingSecret() throws Exception {
        TestAccount account = TestAccount.fresh(mvc, mail, "totp_again");
        String old = setUp(account);
        String fresh = setUp(account);

        assertThat(fresh).isNotEqualTo(old);
        call(account, ENABLE, code(TotpCodes.at(old, clock.instant(), 0)))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.code").value("INVALID_CODE"));
        enable(account, fresh);
    }

    @Test
    @DisplayName(
            "AUTH-44, AUTH-55, ADR 0055 (décision 14) : seule la session du setup active ; une autre, 422 CODE_EXPIRED")
    void auth44OnlyTheSetupSessionEnables() throws Exception {
        TestAccount account = TestAccount.fresh(mvc, mail, "totp_lign");
        String secret = setUp(account);
        Cookie other = login(account);

        mvc.perform(account.client.unsafe(post(ENABLE), other, code(TotpCodes.at(secret, clock.instant(), 0))))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.code").value("CODE_EXPIRED"));
        assertThat(enabled(account)).isFalse();
        enable(account, secret);
    }

    @Test
    @DisplayName("AUTH-44, ADR 0055 (décision 14) : le secret en attente n'est activable que 10 minutes après le setup")
    void auth44PendingSecretExpires() throws Exception {
        TestAccount account = TestAccount.fresh(mvc, mail, "totp_exp");
        String secret = setUp(account);
        clock.advance(Duration.ofMinutes(10));

        call(account, ENABLE, code(TotpCodes.at(secret, clock.instant(), 0)))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.code").value("CODE_EXPIRED"));
        assertThat(enabled(account)).isFalse();
    }

    @Test
    @DisplayName(
            "15.2, ADR 0055 (décision 14) : une requête refusée avant de vérifier un code ne prend pas d'essai TOTP")
    void totpLimitIsOnlyTakenByCodeChecks() throws Exception {
        TestAccount fresh = TestAccount.fresh(mvc, mail, "totp_nolim");
        for (int attempt = 1; attempt <= 6; attempt++) {
            call(fresh, ENABLE, code("000000"))
                    .andExpect(status().isUnprocessableContent())
                    .andExpect(jsonPath("$.code").value("CODE_EXPIRED"));
        }
        String secret = setUp(fresh);
        enable(fresh, secret);
        clock.advance(Duration.ofMinutes(11));
        for (int attempt = 1; attempt <= 6; attempt++) {
            call(fresh, ENABLE, code("000000"))
                    .andExpect(status().isForbidden())
                    .andExpect(jsonPath("$.code").value("FORBIDDEN"));
            call(fresh, DISABLE, code("000000"))
                    .andExpect(status().isForbidden())
                    .andExpect(jsonPath("$.code").value("REAUTH_REQUIRED"));
        }

        Cookie other = login(fresh);
        mvc.perform(fresh.client.unsafe(
                        post("/api/v1/auth/login/totp"), other, code(TotpCodes.at(secret, clock.instant(), 0))))
                .andExpect(status().isNoContent());
    }

    @Test
    @DisplayName(
            "QA-05 : sans session 401, sans jeton CSRF 403, en session restreinte 403, champ inconnu ou trop long 400")
    void qa05AccessIsChecked() throws Exception {
        AuthClient client = new AuthClient(mvc, mail);
        Cookie restricted =
                client.register("totp_restreint@exemple.ca", "totp_restreint").session();
        TestAccount account = TestAccount.fresh(mvc, mail, "totp_csrf");

        for (String path : List.of(SETUP, ENABLE, DISABLE, RECOVERY)) {
            mvc.perform(client.unsafe(post(path), null, code("123456")))
                    .andExpect(status().isUnauthorized())
                    .andExpect(jsonPath("$.code").value("UNAUTHENTICATED"));
            mvc.perform(client.from(post(path)).cookie(account.session))
                    .andExpect(status().isForbidden())
                    .andExpect(jsonPath("$.code").value("FORBIDDEN"));
            mvc.perform(client.unsafe(post(path), restricted, code("123456")))
                    .andExpect(status().isForbidden())
                    .andExpect(jsonPath("$.code").value("FORBIDDEN"));
        }
        for (String path : List.of(ENABLE, DISABLE)) {
            call(account, path, Map.of("code", "123456", "extra", true))
                    .andExpect(status().isBadRequest())
                    .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"));
            call(account, path, code("1".repeat(65)))
                    .andExpect(status().isBadRequest())
                    .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"));
            call(account, path, Map.of())
                    .andExpect(status().isBadRequest())
                    .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"));
        }
        assertThat(enabled(account)).isFalse();
    }
}

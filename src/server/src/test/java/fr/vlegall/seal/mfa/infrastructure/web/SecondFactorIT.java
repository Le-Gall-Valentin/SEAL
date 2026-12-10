package fr.vlegall.seal.mfa.infrastructure.web;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.contains;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import fr.vlegall.seal.authentication.domain.model.ExternalIdentity;
import fr.vlegall.seal.authentication.domain.model.OAuthProvider;
import fr.vlegall.seal.authentication.domain.port.out.OAuthIdentityRepository;
import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.security.web.ClientRoutesController;
import fr.vlegall.seal.support.AuthClient;
import fr.vlegall.seal.support.FakeOAuthProvider;
import fr.vlegall.seal.support.FakeOAuthProvider.GoogleAccount;
import fr.vlegall.seal.support.MutableClock;
import fr.vlegall.seal.support.OAuthFlow;
import fr.vlegall.seal.support.OAuthTestConfiguration;
import fr.vlegall.seal.support.RecordingMailSender;
import fr.vlegall.seal.support.SealIntegrationTest;
import fr.vlegall.seal.support.TestAccount;
import fr.vlegall.seal.support.TotpAccount;
import jakarta.servlet.http.Cookie;
import java.time.Duration;
import java.time.Instant;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.ResultActions;

/** AUTH-24, AUTH-55, QA-05 : second facteur à la connexion et dans le mode sudo (ADR 0055, décisions 3 et 5). */
@SealIntegrationTest
@Import(OAuthTestConfiguration.class)
class SecondFactorIT {

    private static final String LOGIN = "/api/v1/auth/login";
    private static final String LOGIN_TOTP = "/api/v1/auth/login/totp";
    private static final String ME = "/api/v1/auth/me";
    private static final String REAUTH = "/api/v1/auth/reauth";
    private static final String DISABLE = "/api/v1/account/totp/disable";

    @Autowired
    private MockMvc mvc;

    @Autowired
    private RecordingMailSender mail;

    @Autowired
    private MutableClock clock;

    @Autowired
    private FakeOAuthProvider fake;

    @Autowired
    private OAuthIdentityRepository identities;

    @Autowired
    private JdbcClient jdbc;

    @AfterEach
    void reset() {
        mail.reset();
        clock.reset();
        fake.reset();
    }

    private TotpAccount totpAccount(String prefix) throws Exception {
        return TotpAccount.enable(mvc, TestAccount.fresh(mvc, mail, prefix), clock);
    }

    /** Connexion par mot de passe : la session n'a que ce facteur. */
    private Cookie login(TestAccount account) throws Exception {
        return AuthClient.sessionOf(mvc.perform(account.client.unsafe(
                        post(LOGIN), null, Map.of("login", account.username, "password", AuthClient.PASSWORD)))
                .andExpect(status().isNoContent())
                .andReturn());
    }

    private ResultActions me(TestAccount account, Cookie session) throws Exception {
        return mvc.perform(account.client.from(get(ME)).cookie(session));
    }

    private ResultActions secondFactor(TestAccount account, Cookie session, String code) throws Exception {
        return mvc.perform(account.client.unsafe(post(LOGIN_TOTP), session, Map.of("code", code)));
    }

    private static ResultActions mfaRequired(ResultActions actions) throws Exception {
        return actions.andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("MFA_REQUIRED"));
    }

    @Test
    @DisplayName(
            "AUTH-24, ADR 0055 (décision 14) : après désactivation et réactivation, l'ancien facteur ne suffit plus")
    void auth24FactorOfAPreviousActivationNoLongerCounts() throws Exception {
        TotpAccount totp = totpAccount("mfa_reac");
        TestAccount account = totp.account();
        Cookie other = AuthClient.sessionOf(secondFactor(account, login(account), totp.code(clock, 1))
                .andExpect(status().isNoContent())
                .andReturn());
        me(account, other).andExpect(status().isOk());

        mvc.perform(account.client.unsafe(
                        post(DISABLE),
                        totp.session(),
                        Map.of("code", totp.recoveryCodes().get(0))))
                .andExpect(status().isNoContent());
        TotpAccount again = TotpAccount.enable(mvc, account.withSession(totp.session()), clock);

        mfaRequired(me(account, other));
        Cookie renewed = AuthClient.sessionOf(secondFactor(account, other, again.code(clock, 1))
                .andExpect(status().isNoContent())
                .andReturn());
        me(account, renewed).andExpect(status().isOk());
        me(account, again.session()).andExpect(status().isOk());
    }

    @Test
    @DisplayName("AUTH-24 : après le mot de passe, me et les autres API 403 MFA_REQUIRED ; logout et csrf permis")
    void auth24PasswordAloneReachesOnlyTheSecondFactor() throws Exception {
        TotpAccount totp = totpAccount("mfa_pw");
        TestAccount account = totp.account();
        Cookie pending = login(account);

        mfaRequired(me(account, pending));
        mfaRequired(mvc.perform(account.client.from(get("/api/v1/keys/vault")).cookie(pending)));
        mfaRequired(mvc.perform(account.client.from(get("/api/v1/friends")).cookie(pending)));
        mfaRequired(mvc.perform(account.client.unsafe(post(DISABLE), pending, Map.of("code", totp.code(clock, 1)))));
        mfaRequired(mvc.perform(account.client.unsafe(post(REAUTH), pending, Map.of("code", totp.code(clock, 1)))));
        mfaRequired(
                mvc.perform(account.client.from(get("/api/v1/auth/providers")).cookie(pending)));
        mvc.perform(account.client.from(get("/api/v1/csrf")).cookie(pending)).andExpect(status().isNoContent());

        mvc.perform(account.client.unsafe(post("/api/v1/auth/logout"), pending, null))
                .andExpect(status().isNoContent());
        me(account, pending).andExpect(status().isUnauthorized());
    }

    @Test
    @DisplayName(
            "AUTH-24, AUTH-23 : un code valide rend la session complète sous un nouvel identifiant, factors gagne TOTP")
    void auth24ValidCodeCompletesTheSession() throws Exception {
        TotpAccount totp = totpAccount("mfa_ok");
        TestAccount account = totp.account();
        Cookie pending = login(account);

        MvcResult result = secondFactor(account, pending, totp.code(clock, 1))
                .andExpect(status().isNoContent())
                .andReturn();
        Cookie complete = AuthClient.sessionOf(result);

        assertThat(complete.getValue()).isNotEqualTo(pending.getValue());
        me(account, complete)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.factors").value(contains("PASSWORD", "TOTP")))
                .andExpect(jsonPath("$.totpEnabled").value(true));
        me(account, pending).andExpect(status().isUnauthorized());
        secondFactor(account, complete, totp.code(clock, 0))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));
    }

    @Test
    @DisplayName("AUTH-24, AUTH-43 : un code de secours ouvre la session une fois ; un pas déjà accepté est refusé")
    void auth24RecoveryCodeOnceAndReplayRefused() throws Exception {
        TotpAccount totp = totpAccount("mfa_rec");
        TestAccount account = totp.account();
        Cookie first = login(account);
        Cookie second = login(account);

        secondFactor(account, first, totp.recoveryCodes().get(0)).andExpect(status().isNoContent());
        secondFactor(account, second, totp.recoveryCodes().get(0))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.code").value("INVALID_CODE"));
        secondFactor(account, second, totp.acceptedCode())
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.code").value("INVALID_CODE"));
        mfaRequired(me(account, second));
    }

    @Test
    @DisplayName("AUTH-43, ADR 0055 (décision 14) : /me compte les codes de secours non utilisés, 0 sans TOTP")
    void auth43MeCountsUnusedRecoveryCodes() throws Exception {
        TestAccount plain = TestAccount.fresh(mvc, mail, "mfa_cnt0");
        me(plain, login(plain))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.recoveryCodesLeft").value(0));

        TotpAccount totp = totpAccount("mfa_cnt");
        TestAccount account = totp.account();
        me(account, totp.session()).andExpect(jsonPath("$.recoveryCodesLeft").value(10));

        MvcResult result = secondFactor(
                        account, login(account), totp.recoveryCodes().get(0))
                .andExpect(status().isNoContent())
                .andReturn();
        me(account, AuthClient.sessionOf(result))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.recoveryCodesLeft").value(9));
    }

    @Test
    @DisplayName(
            "SEC-20, ADR 0055 (décision 14) : un code refusé à reauth et à la désactivation est journalisé, sans lui")
    void sec20WrongCodeAtReauthAndDisableIsJournaled() throws Exception {
        TotpAccount totp = totpAccount("mfa_jrn2");
        TestAccount account = totp.account();
        String wrong = totp.acceptedCode();

        mvc.perform(account.client.unsafe(post(REAUTH), totp.session(), Map.of("code", wrong)))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.code").value("INVALID_CODE"));
        mvc.perform(account.client.unsafe(post(DISABLE), totp.session(), Map.of("code", wrong)))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.code").value("INVALID_CODE"));

        assertThat(jdbc.sql("SELECT type || ':' || coalesce(details->>'method', '') FROM security_events"
                                + " WHERE user_id = ? AND type LIKE 'LOGIN_FAILED' ORDER BY id")
                        .param(account.id)
                        .query(String.class)
                        .list())
                .containsExactly("LOGIN_FAILED:totp", "LOGIN_FAILED:totp");
        assertThat(jdbc.sql("SELECT count(*) FROM security_events WHERE user_id = ? AND details::text LIKE ?")
                        .param(account.id)
                        .param("%" + wrong + "%")
                        .query(Long.class)
                        .single())
                .isZero();
    }

    @Test
    @DisplayName("SEC-20, SEC-21 : un code faux à login/totp est une connexion échouée au journal, sans le code saisi")
    void sec20WrongSecondFactorIsJournaled() throws Exception {
        TotpAccount totp = totpAccount("mfa_jrn");
        TestAccount account = totp.account();
        Cookie session = login(account);
        // Le code de l'activation, déjà accepté (AUTH-42) : un code refusé à coup sûr.
        String wrong = totp.acceptedCode();

        secondFactor(account, session, wrong).andExpect(status().isUnprocessableContent());
        secondFactor(account, session, totp.code(clock, 1)).andExpect(status().isNoContent());

        assertThat(jdbc.sql("SELECT type || ':' || coalesce(details->>'method', '') FROM security_events"
                                + " WHERE user_id = ? AND type LIKE 'LOGIN_%' ORDER BY id")
                        .param(account.id)
                        .query(String.class)
                        .list())
                .containsExactly("LOGIN_SUCCEEDED:", "LOGIN_FAILED:totp");
        assertThat(jdbc.sql("SELECT count(*) FROM security_events WHERE user_id = ? AND details::text LIKE ?")
                        .param(account.id)
                        .param("%" + wrong + "%")
                        .query(Long.class)
                        .single())
                .isZero();
    }

    @Test
    @DisplayName("AUTH-42 : 5 essais par 5 minutes ; le 6e répond 429 RATE_LIMITED, même avec un bon code")
    void auth42AttemptLimitAtLogin() throws Exception {
        TotpAccount totp = totpAccount("mfa_lim");
        TestAccount account = totp.account();
        Cookie pending = login(account);

        for (int attempt = 2; attempt <= 5; attempt++) {
            secondFactor(account, pending, "000000").andExpect(status().isUnprocessableContent());
        }
        secondFactor(account, pending, totp.code(clock, 1))
                .andExpect(status().isTooManyRequests())
                .andExpect(jsonPath("$.code").value("RATE_LIMITED"));
        mfaRequired(me(account, pending));

        clock.advance(Duration.ofMinutes(5));
        secondFactor(account, pending, totp.code(clock, 0)).andExpect(status().isNoContent());
    }

    @Test
    @DisplayName("AUTH-24 : un compte sans TOTP n'attend aucun second facteur ; login/totp lui répond 403 FORBIDDEN")
    void auth24AccountWithoutTotpIsNotAsked() throws Exception {
        TestAccount account = TestAccount.fresh(mvc, mail, "mfa_none");
        Cookie session = login(account);

        me(account, session)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.factors").value(contains("PASSWORD")))
                .andExpect(jsonPath("$.totpEnabled").value(false));
        mvc.perform(account.client.from(get("/api/v1/keys/vault")).cookie(session))
                .andExpect(status().isNotFound());
        secondFactor(account, session, "123456")
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));
    }

    @Test
    @DisplayName("AUTH-24, ADR 0055 (décision 5) : après un retour OAuth aussi, le TOTP est exigé")
    void auth24OAuthLoginAlsoNeedsTheSecondFactor() throws Exception {
        TotpAccount totp = totpAccount("mfa_oa");
        TestAccount account = totp.account();
        String subject = "1" + UUID.randomUUID().toString().replaceAll("[^0-9]", "");
        identities.link(
                new UserId(account.id),
                ExternalIdentity.of(OAuthProvider.GOOGLE, subject, account.username + "@exemple.ca", true, "Nom"),
                Instant.now());

        Cookie pending = AuthClient.sessionOf(new OAuthFlow(mvc, account.client, fake)
                .signIn("google", GoogleAccount.verified(subject, "g@gmail.com")));

        mfaRequired(me(account, pending));
        // La ré-authentification OAuth n'est pas une porte dérobée : son départ exige aussi le TOTP.
        mfaRequired(mvc.perform(
                account.client.from(get("/oauth2/authorization/google")).cookie(pending)));
        Cookie complete = AuthClient.sessionOf(secondFactor(account, pending, totp.code(clock, 1))
                .andExpect(status().isNoContent())
                .andReturn());
        me(account, complete)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.factors").value(contains("AUTHORIZATION_CODE", "TOTP")));
    }

    @Test
    @DisplayName(
            "AUTH-24 : activer le TOTP fait passer les autres sessions par le second facteur, pas celle qui l'active")
    void auth24EnablingSendsOtherSessionsToTheSecondFactor() throws Exception {
        TestAccount account = TestAccount.fresh(mvc, mail, "mfa_other");
        Cookie other = login(account);
        me(account, other).andExpect(status().isOk());

        TotpAccount totp = TotpAccount.enable(mvc, account, clock);

        mfaRequired(me(account, other));
        me(account, totp.session())
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.factors").value(contains("PASSWORD", "TOTP")));
        me(account, account.session).andExpect(status().isUnauthorized());
    }

    @Test
    @DisplayName(
            "AUTH-24, AUTH-55 : une ré-authentification OAuth partie avant l'activation du TOTP est refusée au retour")
    void auth24OAuthReauthStartedBeforeEnablingIsRefused() throws Exception {
        TestAccount account = TestAccount.fresh(mvc, mail, "mfa_race");
        String subject = "1" + UUID.randomUUID().toString().replaceAll("[^0-9]", "");
        identities.link(
                new UserId(account.id),
                ExternalIdentity.of(OAuthProvider.GOOGLE, subject, account.username + "@exemple.ca", true, "Nom"),
                Instant.now());
        Cookie other = login(account);
        OAuthFlow oauth = new OAuthFlow(mvc, account.client, fake);
        OAuthFlow.Started started = oauth.start("google", other);

        TotpAccount.enable(mvc, account, clock);
        MvcResult callback = oauth.callback(
                started, fake.authorize(started.location(), GoogleAccount.verified(subject, "g@gmail.com")));

        assertThat(callback.getResponse().getHeader("Location")).isEqualTo(ClientRoutesController.rejectedTo(true));
        mfaRequired(me(account, other));
    }

    @Test
    @DisplayName("AUTH-55 : reauth par code TOTP ouvre le mode sudo ; code de secours, double saisie ou aucune refusés")
    void auth55ReauthByTotpCode() throws Exception {
        TotpAccount totp = totpAccount("mfa_sudo");
        TestAccount account = totp.account();
        clock.advance(Duration.ofMinutes(11));
        mvc.perform(account.client.unsafe(
                        post(DISABLE),
                        totp.session(),
                        Map.of("code", totp.recoveryCodes().get(0))))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("REAUTH_REQUIRED"));

        mvc.perform(account.client.unsafe(
                        post(REAUTH),
                        totp.session(),
                        Map.of("code", totp.recoveryCodes().get(1))))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.code").value("INVALID_CODE"));
        mvc.perform(account.client.unsafe(
                        post(REAUTH), totp.session(), Map.of("code", "123456", "password", AuthClient.PASSWORD)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"));
        mvc.perform(account.client.unsafe(post(REAUTH), totp.session(), Map.of()))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"));
        Cookie sudo = AuthClient.sessionOf(mvc.perform(
                        account.client.unsafe(post(REAUTH), totp.session(), Map.of("code", totp.code(clock, 0))))
                .andExpect(status().isNoContent())
                .andReturn());

        mvc.perform(account.client.unsafe(
                        post(DISABLE), sudo, Map.of("code", totp.recoveryCodes().get(2))))
                .andExpect(status().isNoContent());
    }

    @Test
    @DisplayName(
            "QA-05 : login/totp sans session 401, sans jeton CSRF 403, en session restreinte 403, champ inconnu 400")
    void qa05AccessIsChecked() throws Exception {
        TotpAccount totp = totpAccount("mfa_qa");
        TestAccount account = totp.account();
        Cookie pending = login(account);
        AuthClient client = new AuthClient(mvc, mail);
        Cookie restricted =
                client.register("mfa_restreint@exemple.ca", "mfa_restreint").session();

        mvc.perform(client.unsafe(post(LOGIN_TOTP), null, Map.of("code", "123456")))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("UNAUTHENTICATED"));
        mvc.perform(account.client.from(post(LOGIN_TOTP)).cookie(pending))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));
        mvc.perform(client.unsafe(post(LOGIN_TOTP), restricted, Map.of("code", "123456")))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));
        mvc.perform(account.client.unsafe(post(LOGIN_TOTP), pending, Map.of("code", "123456", "extra", 1)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"));
        mfaRequired(me(account, pending));
    }
}

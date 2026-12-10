package fr.vlegall.seal.authentication.infrastructure.web;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import fr.vlegall.seal.authentication.domain.model.ExternalIdentity;
import fr.vlegall.seal.authentication.domain.model.OAuthProvider;
import fr.vlegall.seal.authentication.domain.port.out.OAuthIdentityRepository;
import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.support.AuthClient;
import fr.vlegall.seal.support.FakeOAuthProvider;
import fr.vlegall.seal.support.FakeOAuthProvider.GoogleAccount;
import fr.vlegall.seal.support.MutableClock;
import fr.vlegall.seal.support.OAuthFlow;
import fr.vlegall.seal.support.OAuthTestConfiguration;
import fr.vlegall.seal.support.RecordingMailSender;
import fr.vlegall.seal.support.SealIntegrationTest;
import fr.vlegall.seal.support.TestAccount;
import jakarta.servlet.http.Cookie;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.MockMvc;

/** ACC-04, ADR 0055 (décision 12) : un compte OAuth seul définit un mot de passe, puis peut délier son fournisseur. */
@SealIntegrationTest
@Import(OAuthTestConfiguration.class)
class PasswordSetIT {

    private static final String PASSWORD = "/api/v1/account/password";
    private static final String NEW_PASSWORD = "glacier-orignal-tempete";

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

    /** Compte lié à Google, sans mot de passe, et sa session OAuth (en mode sudo). */
    private Cookie oauthOnly(TestAccount account, String subject) throws Exception {
        identities.link(
                new UserId(account.id),
                ExternalIdentity.of(OAuthProvider.GOOGLE, subject, "g@gmail.com", true, "Nom"),
                Instant.now());
        jdbc.sql("DELETE FROM user_credentials WHERE user_id = :user")
                .param("user", account.id)
                .update();
        return AuthClient.sessionOf(new OAuthFlow(mvc, account.client, fake)
                .signIn("google", GoogleAccount.verified(subject, "g@gmail.com")));
    }

    @Test
    @DisplayName(
            "ACC-04 : mot de passe défini sans currentPassword, puis le fournisseur se délie et le mot de passe ouvre")
    void acc04PasswordSetThenProviderUnlinks() throws Exception {
        TestAccount account = TestAccount.fresh(mvc, mail, "pwset");
        Cookie session = oauthOnly(account, "1" + UUID.randomUUID().toString().replaceAll("[^0-9]", ""));
        mvc.perform(account.client.from(get("/api/v1/account/identities")).cookie(session))
                .andExpect(jsonPath("$.passwordSet").value(false));

        Cookie renewed = AuthClient.sessionOf(
                mvc.perform(account.client.unsafe(post(PASSWORD), session, Map.of("newPassword", NEW_PASSWORD)))
                        .andExpect(status().isNoContent())
                        .andReturn());

        mvc.perform(account.client.from(get("/api/v1/account/identities")).cookie(renewed))
                .andExpect(jsonPath("$.passwordSet").value(true));
        mvc.perform(account.client.unsafe(delete("/api/v1/account/identities/google"), renewed, null))
                .andExpect(status().isNoContent());
        mvc.perform(account.client.unsafe(
                        post("/api/v1/auth/login"), null, Map.of("login", account.username, "password", NEW_PASSWORD)))
                .andExpect(status().isNoContent());
    }

    @Test
    @DisplayName("ACC-04, AUTH-55 : définir hors sudo 403 ; mot de passe faible 422 ; compte qui en a un 400 sans"
            + " currentPassword")
    void acc04PasswordSetIsGuarded() throws Exception {
        TestAccount withPassword = TestAccount.fresh(mvc, mail, "pwset_has");
        mvc.perform(withPassword.unsafe(post(PASSWORD), Map.of("newPassword", NEW_PASSWORD)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"));

        TestAccount account = TestAccount.fresh(mvc, mail, "pwset_guard");
        Cookie session = oauthOnly(account, "1" + UUID.randomUUID().toString().replaceAll("[^0-9]", ""));
        mvc.perform(account.client.unsafe(post(PASSWORD), session, Map.of("newPassword", "court")))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.code").value("PASSWORD_TOO_WEAK"));
        clock.advance(Duration.ofMinutes(11));
        mvc.perform(account.client.unsafe(post(PASSWORD), session, Map.of("newPassword", NEW_PASSWORD)))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("REAUTH_REQUIRED"));
    }

    @Test
    @DisplayName("ACC-04, ADR 0055 (décision 14) : la définition prend la limite du changement ; au-delà, 429")
    void acc04PasswordSetIsRateLimited() throws Exception {
        TestAccount account = TestAccount.fresh(mvc, mail, "pwset_lim");
        Cookie session = oauthOnly(account, "1" + UUID.randomUUID().toString().replaceAll("[^0-9]", ""));
        List<Integer> statuses = new ArrayList<>();
        // 60 tentatives par IP et par 15 minutes (15.2), partagées avec la connexion.
        for (int attempt = 0; attempt <= 60; attempt++) {
            statuses.add(mvc.perform(account.client.unsafe(post(PASSWORD), session, Map.of("newPassword", "court")))
                    .andReturn()
                    .getResponse()
                    .getStatus());
        }

        assertThat(statuses.getFirst()).isEqualTo(422);
        assertThat(statuses).contains(429);
        mvc.perform(account.client.unsafe(post(PASSWORD), session, Map.of("newPassword", NEW_PASSWORD)))
                .andExpect(status().isTooManyRequests())
                .andExpect(jsonPath("$.code").value("RATE_LIMITED"));
        assertThat(jdbc.sql("SELECT count(*) FROM user_credentials WHERE user_id = :user")
                        .param("user", account.id)
                        .query(Long.class)
                        .single())
                .isZero();
    }
}

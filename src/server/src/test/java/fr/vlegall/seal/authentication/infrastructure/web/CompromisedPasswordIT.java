package fr.vlegall.seal.authentication.infrastructure.web;

import static org.assertj.core.api.Assertions.assertThat;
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
import fr.vlegall.seal.support.FakePwnedPasswords;
import fr.vlegall.seal.support.OAuthFlow;
import fr.vlegall.seal.support.OAuthTestConfiguration;
import fr.vlegall.seal.support.RecordingMailSender;
import fr.vlegall.seal.support.SealIntegrationTest;
import fr.vlegall.seal.support.TestAccount;
import jakarta.servlet.http.Cookie;
import java.io.IOException;
import java.time.Duration;
import java.time.Instant;
import java.util.Map;
import java.util.UUID;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;

/** AUTH-12, ADR 0055 (décision 11) : refus des mots de passe compromis, par k-anonymat, sans bloquer en cas de panne. */
@SealIntegrationTest
@Import(OAuthTestConfiguration.class)
@ExtendWith(OutputCaptureExtension.class)
class CompromisedPasswordIT {

    private static final String LEAKED = "correct-horse-battery-staple-leaked";
    private static final String RESET = "/api/v1/auth/password-reset";
    private static final Pattern LINK =
            Pattern.compile("(?m)^https://\\S+/mot-de-passe/nouveau#jeton=([A-Za-z0-9_-]{43})$");
    private static final FakePwnedPasswords FAKE;

    static {
        try {
            FAKE = FakePwnedPasswords.start();
        } catch (IOException e) {
            throw new IllegalStateException(e);
        }
    }

    @DynamicPropertySource
    static void pwnedPasswords(DynamicPropertyRegistry registry) {
        registry.add("seal.compromised-passwords.url", FAKE::url);
    }

    @Autowired
    private MockMvc mvc;

    @Autowired
    private RecordingMailSender mail;

    @Autowired
    private FakeOAuthProvider oauth;

    @Autowired
    private OAuthIdentityRepository identities;

    @Autowired
    private JdbcClient jdbc;

    @AfterEach
    void reset() {
        FAKE.reset();
        mail.reset();
        oauth.reset();
    }

    @AfterAll
    static void stop() {
        FAKE.close();
    }

    private Map<String, Object> registration(String username, String password) {
        Map<String, Object> body = AuthClient.registration(username + "@exemple.ca", username);
        body.put("password", password);
        return body;
    }

    @Test
    @DisplayName("AUTH-12 : seul le préfixe de 5 caractères du SHA-1 sort, par un GET sans corps")
    void auth12OnlyTheFiveCharacterPrefixLeaves() throws Exception {
        AuthClient client = new AuthClient(mvc, mail);

        client.register("pwned_prefix@exemple.ca", "pwned_prefix");

        String hash = FakePwnedPasswords.sha1(AuthClient.PASSWORD);
        assertThat(FAKE.received())
                .containsExactly(new FakePwnedPasswords.Received("GET", "/range/" + hash.substring(0, 5), 0));
    }

    @Test
    @DisplayName("AUTH-12 : un mot de passe compromis est refusé à l'inscription (422 PASSWORD_COMPROMISED)")
    void auth12CompromisedPasswordIsRefusedAtRegistration() throws Exception {
        FAKE.compromise(LEAKED);
        AuthClient client = new AuthClient(mvc, mail);

        mvc.perform(client.unsafe(post("/api/v1/auth/register"), null, registration("pwned_reg", LEAKED)))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.code").value("PASSWORD_COMPROMISED"));
    }

    @Test
    @DisplayName(
            "AUTH-12, ACC-01 : un nouveau mot de passe compromis est refusé au changement (422 PASSWORD_COMPROMISED)")
    void auth12CompromisedPasswordIsRefusedAtChange() throws Exception {
        TestAccount account = TestAccount.fresh(mvc, mail, "pwned_chg");
        FAKE.compromise(LEAKED);

        mvc.perform(account.unsafe(
                        post("/api/v1/account/password"),
                        Map.of("currentPassword", AuthClient.PASSWORD, "newPassword", LEAKED)))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.code").value("PASSWORD_COMPROMISED"));
    }

    @Test
    @DisplayName(
            "AUTH-12, AUTH-70 : un mot de passe compromis est refusé à la réinitialisation ; le lien reste utilisable")
    void auth12CompromisedPasswordIsRefusedAtReset() throws Exception {
        AuthClient owner = new AuthClient(mvc, mail);
        AuthClient.Registered account = owner.register("pwned_rst@exemple.ca", "pwned_rst");
        owner.verify(account);
        mail.reset();
        FAKE.compromise(LEAKED);
        AuthClient client = new AuthClient(mvc, mail);
        mvc.perform(client.unsafe(post(RESET + "/request"), null, Map.of("email", account.email())))
                .andExpect(status().isNoContent());
        Matcher link = LINK.matcher(mail.sentTo(account.email()).getLast().getText());
        assertThat(link.find()).isTrue();
        String token = link.group(1);

        mvc.perform(client.unsafe(post(RESET + "/confirm"), null, Map.of("token", token, "password", LEAKED)))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.code").value("PASSWORD_COMPROMISED"));

        mvc.perform(client.unsafe(post(RESET + "/inspect"), null, Map.of("token", token)))
                .andExpect(status().isOk());
        mvc.perform(client.unsafe(
                        post("/api/v1/auth/login"),
                        null,
                        Map.of("login", account.username(), "password", AuthClient.PASSWORD)))
                .andExpect(status().isNoContent());
    }

    @Test
    @DisplayName("AUTH-12, ACC-04 : un mot de passe compromis est refusé à la définition, rien n'est écrit")
    void auth12CompromisedPasswordIsRefusedAtDefinition() throws Exception {
        TestAccount account = TestAccount.fresh(mvc, mail, "pwned_def");
        String subject = "1" + UUID.randomUUID().toString().replaceAll("[^0-9]", "");
        identities.link(
                new UserId(account.id),
                ExternalIdentity.of(OAuthProvider.GOOGLE, subject, "g@gmail.com", true, "Nom"),
                Instant.now());
        jdbc.sql("DELETE FROM user_credentials WHERE user_id = :user")
                .param("user", account.id)
                .update();
        Cookie session = AuthClient.sessionOf(new OAuthFlow(mvc, account.client, oauth)
                .signIn("google", GoogleAccount.verified(subject, "g@gmail.com")));
        FAKE.compromise(LEAKED);

        mvc.perform(account.client.unsafe(post("/api/v1/account/password"), session, Map.of("newPassword", LEAKED)))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.code").value("PASSWORD_COMPROMISED"));

        assertThat(jdbc.sql("SELECT count(*) FROM user_credentials WHERE user_id = :user")
                        .param("user", account.id)
                        .query(Long.class)
                        .single())
                .isZero();
    }

    @Test
    @DisplayName("AUTH-12 : un mot de passe faible est refusé sans interroger le service (PASSWORD_TOO_WEAK)")
    void auth12WeakPasswordNeverLeaves() throws Exception {
        AuthClient client = new AuthClient(mvc, mail);

        mvc.perform(client.unsafe(post("/api/v1/auth/register"), null, registration("pwned_weak", "court")))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.code").value("PASSWORD_TOO_WEAK"));
        assertThat(FAKE.received()).isEmpty();
    }

    @Test
    @DisplayName("AUTH-12, ADR 0055 : service en panne → inscription réussie et WARN, sans le mot de passe")
    void auth12OutageLetsRegistrationThrough(CapturedOutput output) throws Exception {
        FAKE.failWith(503);
        AuthClient client = new AuthClient(mvc, mail);

        client.register("pwned_down@exemple.ca", "pwned_down");

        assertThat(output.getAll())
                .contains("WARN")
                .contains("AUTH-12")
                .doesNotContain(AuthClient.PASSWORD)
                .doesNotContain(FakePwnedPasswords.sha1(AuthClient.PASSWORD).substring(5));
    }

    @Test
    @DisplayName("AUTH-12, ADR 0055 : le service a 3 secondes ; au-delà, l'inscription continue")
    void auth12SlowServiceTimesOutAfterThreeSeconds(CapturedOutput output) throws Exception {
        FAKE.delay(Duration.ofSeconds(6));
        AuthClient client = new AuthClient(mvc, mail);
        long start = System.nanoTime();

        client.register("pwned_slow@exemple.ca", "pwned_slow");

        assertThat(Duration.ofNanos(System.nanoTime() - start)).isLessThan(Duration.ofSeconds(5));
        assertThat(output.getAll()).contains("AUTH-12");
    }
}

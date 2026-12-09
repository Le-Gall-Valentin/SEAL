package fr.vlegall.seal.authentication.infrastructure.web;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import fr.vlegall.seal.support.AuthClient;
import fr.vlegall.seal.support.FakePwnedPasswords;
import fr.vlegall.seal.support.RecordingMailSender;
import fr.vlegall.seal.support.SealIntegrationTest;
import fr.vlegall.seal.support.TestAccount;
import java.io.IOException;
import java.time.Duration;
import java.util.Map;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;

/** AUTH-12, ADR 0055 (décision 11) : refus des mots de passe compromis, par k-anonymat, sans bloquer en cas de panne. */
@SealIntegrationTest
@ExtendWith(OutputCaptureExtension.class)
class CompromisedPasswordIT {

    private static final String LEAKED = "correct-horse-battery-staple-leaked";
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

    @AfterEach
    void reset() {
        FAKE.reset();
        mail.reset();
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

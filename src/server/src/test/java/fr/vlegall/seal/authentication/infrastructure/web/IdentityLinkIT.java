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
import fr.vlegall.seal.support.OAuthFlow.Started;
import fr.vlegall.seal.support.OAuthTestConfiguration;
import fr.vlegall.seal.support.RecordingMailSender;
import fr.vlegall.seal.support.SealIntegrationTest;
import fr.vlegall.seal.support.TestAccount;
import jakarta.servlet.http.Cookie;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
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

/** ACC-04, AUTH-55, QA-05 : lier et délier un fournisseur (ADR 0055, section 14.2). */
@SealIntegrationTest
@Import(OAuthTestConfiguration.class)
class IdentityLinkIT {

    private static final String IDENTITIES = "/api/v1/account/identities";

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

    private static String googleSubject() {
        return "1" + UUID.randomUUID().toString().replaceAll("[^0-9]", "");
    }

    private ResultActions startLink(TestAccount account, Cookie session, String provider) throws Exception {
        return mvc.perform(account.client.unsafe(post(IDENTITIES + "/" + provider + "/link"), session, null));
    }

    /** Départ de liaison accepté, consentement de cette identité Google, puis retour. */
    private MvcResult linkGoogle(TestAccount account, Cookie session, String subject, String email) throws Exception {
        startLink(account, session, "google").andExpect(status().isNoContent());
        OAuthFlow oauth = new OAuthFlow(mvc, account.client, fake);
        Started started = oauth.start("google", session);
        assertThat(OAuthFlow.query(started.location())).containsEntry("prompt", "select_account");
        return oauth.callback(started, fake.authorize(started.location(), GoogleAccount.verified(subject, email)));
    }

    private List<String> eventTypes(TestAccount account) {
        return jdbc.sql("SELECT type FROM security_events WHERE user_id = :user ORDER BY id")
                .param("user", account.id)
                .query(String.class)
                .list();
    }

    @Test
    @DisplayName("ACC-04 : la liaison en mode sudo lie l'identité, ne renomme pas la session et mène à /parametres")
    void acc04LinkingInSudoLinksTheIdentity() throws Exception {
        TestAccount account = TestAccount.fresh(mvc, mail, "link_ok");
        String subject = googleSubject();

        MvcResult callback = linkGoogle(account, account.session, subject, "vu@gmail.com");

        assertThat(callback.getResponse().getHeader("Location")).isEqualTo("/parametres");
        assertThat(callback.getResponse().getCookie(AuthClient.SESSION_COOKIE)).isNull();
        mvc.perform(account.safe(get(IDENTITIES)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.passwordSet").value(true))
                .andExpect(jsonPath("$.providers[0].provider").value("google"))
                .andExpect(jsonPath("$.providers[0].email").value("vu@gmail.com"))
                .andExpect(jsonPath("$.providers[0].linkedAt").isString());
        assertThat(identities.findUser(OAuthProvider.GOOGLE, subject)).contains(new UserId(account.id));
        assertThat(eventTypes(account)).contains("OAUTH_LINKED");
    }

    @Test
    @DisplayName("ACC-04, AUTH-55 : liaison hors sudo 403 REAUTH_REQUIRED ; fournisseur inconnu 404 ; déjà lié 409")
    void acc04LinkStartIsGuarded() throws Exception {
        TestAccount account = TestAccount.fresh(mvc, mail, "link_guard");
        identities.link(
                new UserId(account.id),
                ExternalIdentity.of(OAuthProvider.GOOGLE, googleSubject(), "g@gmail.com", true, "Nom"),
                Instant.now());

        startLink(account, account.session, "google")
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("OAUTH_ALREADY_LINKED"));
        startLink(account, account.session, "facebook")
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("NOT_FOUND"));
        clock.advance(Duration.ofMinutes(11));
        startLink(account, account.session, "github")
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("REAUTH_REQUIRED"));
    }

    @Test
    @DisplayName("ACC-04 : un départ vers un fournisseur non lié, sans liaison demandée, ne lie rien")
    void acc04NoLinkWithoutALinkStart() throws Exception {
        TestAccount account = TestAccount.fresh(mvc, mail, "link_none");

        MvcResult start =
                mvc.perform(account.safe(get("/oauth2/authorization/google"))).andReturn();

        assertThat(start.getResponse().getStatus()).isEqualTo(302);
        assertThat(start.getResponse().getHeader("Location")).isEqualTo("/parametres?erreur=REQUEST_REJECTED");
        mvc.perform(account.safe(get(IDENTITIES)))
                .andExpect(jsonPath("$.providers.length()").value(0));
    }

    @Test
    @DisplayName(
            "ACC-04 (point de vigilance 5) : identité liée à un autre compte → /parametres?erreur=OAUTH_ALREADY_LINKED,"
                    + " sans liaison ni renommage")
    void acc04IdentityOfAnotherAccountIsRefused() throws Exception {
        TestAccount owner = TestAccount.fresh(mvc, mail, "link_owner");
        TestAccount attacker = TestAccount.fresh(mvc, mail, "link_thief");
        String subject = googleSubject();
        identities.link(
                new UserId(owner.id),
                ExternalIdentity.of(OAuthProvider.GOOGLE, subject, "o@gmail.com", true, "Nom"),
                Instant.now());

        MvcResult callback = linkGoogle(attacker, attacker.session, subject, "o@gmail.com");

        assertThat(callback.getResponse().getHeader("Location")).isEqualTo("/parametres?erreur=OAUTH_ALREADY_LINKED");
        assertThat(callback.getResponse().getCookie(AuthClient.SESSION_COOKIE)).isNull();
        assertThat(identities.findUser(OAuthProvider.GOOGLE, subject)).contains(new UserId(owner.id));
        mvc.perform(attacker.safe(get(IDENTITIES)))
                .andExpect(jsonPath("$.providers.length()").value(0));
    }

    @Test
    @DisplayName("ACC-04 : la liaison demandée sert une fois ; le départ suivant redevient une ré-authentification")
    void acc04LinkStartIsSingleUse() throws Exception {
        TestAccount account = TestAccount.fresh(mvc, mail, "link_once");
        linkGoogle(account, account.session, googleSubject(), "a@gmail.com");

        startLink(account, account.session, "github").andExpect(status().isNoContent());
        new OAuthFlow(mvc, account.client, fake).start("github", account.session);
        MvcResult again =
                mvc.perform(account.safe(get("/oauth2/authorization/github"))).andReturn();

        assertThat(again.getResponse().getHeader("Location")).isEqualTo("/parametres?erreur=REQUEST_REJECTED");
    }

    @Test
    @DisplayName("ACC-04 : délier, en mode sudo, journalise OAUTH_UNLINKED ; un fournisseur non lié répond 404")
    void acc04Unlink() throws Exception {
        TestAccount account = TestAccount.fresh(mvc, mail, "unlink_ok");
        identities.link(
                new UserId(account.id),
                ExternalIdentity.of(OAuthProvider.GOOGLE, googleSubject(), "g@gmail.com", true, "Nom"),
                Instant.now());

        mvc.perform(account.unsafe(delete(IDENTITIES + "/github"), null))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("NOT_FOUND"));
        mvc.perform(account.unsafe(delete(IDENTITIES + "/google"), null)).andExpect(status().isNoContent());

        mvc.perform(account.safe(get(IDENTITIES)))
                .andExpect(jsonPath("$.providers.length()").value(0));
        assertThat(eventTypes(account)).contains("OAUTH_UNLINKED");
        clock.advance(Duration.ofMinutes(11));
        mvc.perform(account.unsafe(delete(IDENTITIES + "/google"), null))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("REAUTH_REQUIRED"));
    }

    @Test
    @DisplayName(
            "ACC-04 : délier la dernière méthode de connexion d'un compte sans mot de passe → 409 LAST_LOGIN_METHOD")
    void acc04LastLoginMethodStays() throws Exception {
        TestAccount account = TestAccount.fresh(mvc, mail, "unlink_last");
        String subject = googleSubject();
        identities.link(
                new UserId(account.id),
                ExternalIdentity.of(OAuthProvider.GOOGLE, subject, "g@gmail.com", true, "Nom"),
                Instant.now());
        jdbc.sql("DELETE FROM user_credentials WHERE user_id = :user")
                .param("user", account.id)
                .update();
        Cookie oauth = AuthClient.sessionOf(new OAuthFlow(mvc, account.client, fake)
                .signIn("google", GoogleAccount.verified(subject, "g@gmail.com")));

        mvc.perform(account.client.unsafe(delete(IDENTITIES + "/google"), oauth, null))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("LAST_LOGIN_METHOD"));
        assertThat(identities.findUser(OAuthProvider.GOOGLE, subject)).contains(new UserId(account.id));
    }

    @Test
    @DisplayName("QA-05 : link et délier sans session 401, sans jeton CSRF 403, en session restreinte 403")
    void qa05AccessIsChecked() throws Exception {
        AuthClient client = new AuthClient(mvc, mail);
        Cookie restricted =
                client.register("link_restreint@exemple.ca", "link_restreint").session();
        TestAccount account = TestAccount.fresh(mvc, mail, "link_csrf");

        for (var request : List.of(post(IDENTITIES + "/google/link"), delete(IDENTITIES + "/google"))) {
            mvc.perform(client.unsafe(request, null, null)).andExpect(status().isUnauthorized());
        }
        mvc.perform(client.from(post(IDENTITIES + "/google/link")).cookie(account.session))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));
        mvc.perform(client.from(delete(IDENTITIES + "/google")).cookie(account.session))
                .andExpect(status().isForbidden());
        mvc.perform(client.unsafe(post(IDENTITIES + "/google/link"), restricted, null))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));
    }
}

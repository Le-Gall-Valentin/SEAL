package fr.vlegall.seal.authentication.infrastructure.web;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import fr.vlegall.seal.authentication.domain.model.OAuthProvider;
import fr.vlegall.seal.authentication.domain.port.out.OAuthIdentityRepository;
import fr.vlegall.seal.security.web.ClientRoutesController;
import fr.vlegall.seal.support.AuthClient;
import fr.vlegall.seal.support.FakeOAuthProvider;
import fr.vlegall.seal.support.FakeOAuthProvider.MicrosoftAccount;
import fr.vlegall.seal.support.MicrosoftOAuthTestConfiguration;
import fr.vlegall.seal.support.OAuthFlow;
import fr.vlegall.seal.support.RecordingMailSender;
import fr.vlegall.seal.support.SealIntegrationTest;
import jakarta.servlet.http.Cookie;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Import;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

/** AUTH-34, AUTH-31 : connexion Microsoft multi-locataire, courriel jamais tenu pour vérifié. */
@SealIntegrationTest
@Import(MicrosoftOAuthTestConfiguration.class)
class MicrosoftOAuthIT {

    @Autowired
    private MockMvc mvc;

    @Autowired
    private RecordingMailSender mail;

    @Autowired
    private FakeOAuthProvider fake;

    @Autowired
    private OAuthIdentityRepository identities;

    @AfterEach
    void reset() {
        mail.reset();
        fake.reset();
    }

    private static String unique(String prefix) {
        return prefix + UUID.randomUUID().toString().substring(0, 8);
    }

    private MvcResult signIn(AuthClient client, MicrosoftAccount account) throws Exception {
        return new OAuthFlow(mvc, client, fake).signIn("microsoft", account);
    }

    @Test
    @DisplayName("AUTH-34 : le fournisseur est proposé, et son départ porte PKCE S256 vers le point common")
    void auth34MicrosoftIsOffered() throws Exception {
        AuthClient client = new AuthClient(mvc, mail);

        mvc.perform(client.from(get("/api/v1/auth/providers")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.providers[0]").value("microsoft"));
        OAuthFlow.Started started = new OAuthFlow(mvc, client, fake).start("microsoft");
        assertThat(OAuthFlow.query(started.location()))
                .containsEntry("code_challenge_method", "S256")
                .containsEntry("scope", "openid email profile");
    }

    @Test
    @DisplayName("AUTH-34 : deux locataires acceptés ; chaque identité est tid:oid")
    void auth34TwoTenantsAreAccepted() throws Exception {
        for (String tenant :
                new String[] {UUID.randomUUID().toString(), UUID.randomUUID().toString()}) {
            String oid = UUID.randomUUID().toString();
            MvcResult result =
                    signIn(new AuthClient(mvc, mail), MicrosoftAccount.of(tenant, oid, unique("ms") + "@outlook.com"));

            assertThat(result.getResponse().getHeader("Location")).isEqualTo(ClientRoutesController.CHOOSE_USERNAME);
        }
    }

    @Test
    @DisplayName("AUTH-34 : un iss d'un autre tid que celui du jeton est refusé")
    void auth34IssuerOfAnotherTenantIsRefused() throws Exception {
        String tenant = UUID.randomUUID().toString();
        fake.tweakIdTokens(claims -> claims.issuer("https://login.microsoftonline.com/" + UUID.randomUUID() + "/v2.0"));

        MvcResult result = signIn(
                new AuthClient(mvc, mail),
                MicrosoftAccount.of(tenant, UUID.randomUUID().toString(), unique("ms") + "@outlook.com"));

        assertThat(result.getResponse().getHeader("Location")).isEqualTo(ClientRoutesController.LOGIN_REQUEST_REJECTED);
    }

    @Test
    @DisplayName("AUTH-34, AUTH-15 : le courriel Microsoft n'est pas cru : compte en attente et code SEAL envoyé")
    void auth34EmailIsNeverTrusted() throws Exception {
        AuthClient client = new AuthClient(mvc, mail);
        String tenant = UUID.randomUUID().toString();
        String oid = UUID.randomUUID().toString();
        String email = unique("msnew") + "@outlook.com";
        String username = unique("ms");

        Cookie pending = AuthClient.sessionOf(signIn(client, MicrosoftAccount.of(tenant, oid, email)));
        Cookie session = AuthClient.sessionOf(mvc.perform(client.unsafe(
                        post("/api/v1/auth/oauth/complete"),
                        pending,
                        Map.of("username", username, "displayName", "Nom")))
                .andExpect(status().isNoContent())
                .andReturn());

        mvc.perform(client.from(get("/api/v1/auth/me")).cookie(session))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("PENDING_EMAIL"));
        assertThat(client.codeSentTo(email)).matches("[0-9]{6}");
        assertThat(identities.findUser(OAuthProvider.MICROSOFT, tenant + ":" + oid))
                .isPresent();
    }
}

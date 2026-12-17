package fr.vlegall.seal.authentication.infrastructure.web;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import fr.vlegall.seal.support.AuthClient;
import fr.vlegall.seal.support.MutableClock;
import fr.vlegall.seal.support.RecordingMailSender;
import fr.vlegall.seal.support.SealIntegrationTest;
import fr.vlegall.seal.support.TestAccount;
import fr.vlegall.seal.support.TotpAccount;
import jakarta.servlet.http.Cookie;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import tools.jackson.databind.JsonNode;

/** ACC-08, QA-05 : journal de sécurité consultable par son titulaire (ADR 0058, décisions 2 et 3). */
@SealIntegrationTest
class SecurityEventsIT {

    private static final String EVENTS = "/api/v1/account/security-events";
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

    @AfterEach
    void reset() {
        mail.reset();
        clock.reset();
    }

    private ResultActions events(TestAccount account, @Nullable String query) throws Exception {
        return mvc.perform(account.safe(get(EVENTS + (query == null ? "" : "?" + query))));
    }

    private JsonNode page(TestAccount account, @Nullable String query) throws Exception {
        return AuthClient.body(events(account, query).andExpect(status().isOk()).andReturn());
    }

    private static List<JsonNode> items(JsonNode page) {
        List<JsonNode> items = new ArrayList<>();
        page.get("items").forEach(items::add);
        return items;
    }

    private void insert(UUID user, String type, @Nullable String ip, String details) {
        jdbc.sql("INSERT INTO security_events (user_id, type, ip, user_agent, details)"
                        + " VALUES (?, ?, CAST(? AS inet), ?, CAST(? AS jsonb))")
                .param(user)
                .param(type)
                .param(ip)
                .param(FIREFOX_LINUX)
                .param(details)
                .update();
    }

    private void failedLogin(TestAccount account, String userAgent) throws Exception {
        mvc.perform(account.client
                        .unsafe(
                                post("/api/v1/auth/login"),
                                null,
                                Map.of("login", account.username, "password", "mauvais-mot-de-passe-1"))
                        .header("User-Agent", userAgent))
                .andExpect(status().isUnauthorized());
    }

    @Test
    @DisplayName("ACC-08, QA-05 : 401 sans session")
    void acc08RequiresASession() throws Exception {
        mvc.perform(get(EVENTS))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("UNAUTHENTICATED"));
    }

    @Test
    @DisplayName("ACC-08, AUTH-24 : 403 MFA_REQUIRED pour une session qui n'a que le mot de passe")
    void acc08RequiresTheFullSession() throws Exception {
        TotpAccount totp = TotpAccount.enable(mvc, TestAccount.fresh(mvc, mail, "jrn_mfa"), clock);
        TestAccount account = totp.account();
        Cookie pending = AuthClient.sessionOf(mvc.perform(account.client.unsafe(
                        post("/api/v1/auth/login"),
                        null,
                        Map.of("login", account.username, "password", AuthClient.PASSWORD)))
                .andExpect(status().isNoContent())
                .andReturn());

        mvc.perform(account.client.from(get(EVENTS)).cookie(pending))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("MFA_REQUIRED"));
    }

    @Test
    @DisplayName(
            "ACC-08 : le titulaire voit ses connexions, la plus récente d'abord, appareil, adresse tronquée et méthode")
    void acc08OwnerSeesHisLoginsNewestFirst() throws Exception {
        TestAccount account = TestAccount.fresh(mvc, mail, "jrn_own");
        failedLogin(account, FIREFOX_LINUX);

        List<JsonNode> items = items(page(account, null));

        JsonNode failed = items.getFirst();
        assertThat(failed.get("type").asString()).isEqualTo("LOGIN_FAILED");
        assertThat(failed.get("detail").asString()).isEqualTo("password");
        assertThat(failed.get("ipPrefix").asString()).matches("\\d{1,3}\\.\\d{1,3}\\.\\d{1,3}\\.x");
        assertThat(failed.get("browser").asString()).isEqualTo("Firefox");
        assertThat(failed.get("os").asString()).isEqualTo("Linux");
        assertThat(failed.get("occurredAt").asString()).endsWith("Z");
        assertThat(items).extracting(item -> item.get("type").asString()).contains("ACCOUNT_REGISTERED");
    }

    @Test
    @DisplayName("ACC-08, QA-05 : 403 pour une session dont le courriel n'est pas encore vérifié")
    void acc08RefusesAnUnverifiedSession() throws Exception {
        AuthClient client = new AuthClient(mvc, mail);
        String name = TestAccount.name("jrn_unv");
        AuthClient.Registered pending = client.register(name + "@exemple.ca", name);

        mvc.perform(client.from(get(EVENTS)).cookie(pending.session()))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));
    }

    @Test
    @DisplayName("ACC-08, SEC-20, ADR 0058 (décision 10) : un User-Agent refusé par le pare-feu ne cache pas la"
            + " connexion refusée : 401, et l'événement reste au journal")
    void acc08ControlCharacterUserAgentKeepsTheFailedLogin() throws Exception {
        TestAccount account = TestAccount.fresh(mvc, mail, "jrn_nel");
        String nel = "Mozilla/5.0 \u0085 Firefox/133.0";

        failedLogin(account, nel);
        mvc.perform(new AuthClient(mvc, mail)
                        .unsafe(
                                post("/api/v1/auth/login"),
                                null,
                                Map.of("login", account.username, "password", AuthClient.PASSWORD))
                        .header("User-Agent", nel))
                .andExpect(status().isNoContent());

        List<JsonNode> items = items(page(account, null));
        assertThat(items).extracting(item -> item.get("type").asString()).startsWith("LOGIN_SUCCEEDED", "LOGIN_FAILED");
        assertThat(items.get(0).get("detail").isNull())
                .as("connexion réussie : ni méthode ni fournisseur")
                .isTrue();
        assertThat(items.get(1).get("browser").isNull()).isTrue();
    }

    @Test
    @DisplayName("ACC-08, SEC-03 : jamais l'événement d'un autre compte, même avec un curseur pris chez lui")
    void acc08NeverShowsAnotherAccountsEvents() throws Exception {
        TestAccount victim = TestAccount.fresh(mvc, mail, "jrn_vic");
        TestAccount attacker = TestAccount.fresh(mvc, mail, "jrn_att");
        failedLogin(victim, FIREFOX_LINUX);
        String victimEvent = items(page(victim, null)).getFirst().get("id").asString();

        JsonNode own = page(attacker, null);
        assertThat(items(own)).isNotEmpty();
        String plain = own.toString();
        String cursor = events(attacker, "before=" + UUID.randomUUID())
                .andExpect(status().isOk())
                .andReturn()
                .getResponse()
                .getContentAsString();
        String stolen = events(attacker, "before=" + victimEvent)
                .andExpect(status().isOk())
                .andReturn()
                .getResponse()
                .getContentAsString();

        assertThat(List.of(plain, cursor, stolen))
                .allSatisfy(body -> assertThat(body).doesNotContain(victimEvent));
    }

    @Test
    @DisplayName("ACC-08, SEC-21 : liste blanche des types, aucun détail brut, IPv6 tronquée à son /48")
    void acc08WhitelistsTypesAndNeverReturnsRawDetails() throws Exception {
        TestAccount account = TestAccount.fresh(mvc, mail, "jrn_wl");
        insert(account.id, "SUBKEY_PUBLISHED", null, "{\"ekId\":\"zz-sous-cle\"}");
        insert(account.id, "FRIEND_REMOVED", null, "{\"friend\":\"zz-ami\"}");
        insert(
                account.id,
                "IDENTITY_KEY_RESET",
                "2001:db8:1234:5678::1",
                "{\"serial\":\"zz-serie\",\"correlationId\":\"zz-correlation\",\"email\":\"z***@exemple.ca\"}");
        insert(account.id, "OAUTH_LINKED", null, "{\"provider\":\"github\",\"correlationId\":\"zz-correlation\"}");
        insert(account.id, "SESSION_REVOKED", null, "{\"sessions\":\"2\"}");

        String body = events(account, null).andReturn().getResponse().getContentAsString();
        List<JsonNode> items = items(page(account, null));

        assertThat(items)
                .extracting(item -> item.get("type").asString())
                .doesNotContain("SUBKEY_PUBLISHED", "FRIEND_REMOVED")
                .contains("IDENTITY_KEY_RESET", "OAUTH_LINKED", "SESSION_REVOKED");
        assertThat(body)
                .doesNotContain("zz-sous-cle", "zz-ami", "zz-serie", "zz-correlation", "z***@exemple.ca")
                .doesNotContain("details")
                .doesNotContain("correlationId")
                .doesNotContain("Mozilla");
        JsonNode reset = items.stream()
                .filter(item -> item.get("type").asString().equals("IDENTITY_KEY_RESET"))
                .findFirst()
                .orElseThrow();
        assertThat(reset.get("ipPrefix").asString()).isEqualTo("2001:db8:1234::x");
        assertThat(reset.get("detail").isNull()).isTrue();
        assertThat(items)
                .filteredOn(item -> item.get("type").asString().equals("OAUTH_LINKED"))
                .extracting(item -> item.get("detail").asString())
                .containsExactly("github");
        assertThat(items)
                .filteredOn(item -> item.get("type").asString().equals("SESSION_REVOKED"))
                .extracting(item -> item.get("detail").asString())
                .containsExactly("2");
    }

    @Test
    @DisplayName("ACC-08 : pagination par curseur, sans trou ni doublon, 20 par défaut, suite vide à la fin")
    void acc08PaginatesWithoutGapsOrDuplicates() throws Exception {
        TestAccount account = TestAccount.fresh(mvc, mail, "jrn_page");
        for (int i = 0; i < 25; i++) {
            insert(account.id, "LOGOUT", "10.0.0." + i, "{}");
        }
        int total = items(page(account, "limit=50")).size();

        JsonNode first = page(account, null);
        assertThat(items(first)).hasSize(20);
        List<String> seen = new ArrayList<>();
        String next = null;
        do {
            JsonNode current = page(account, "limit=7" + (next == null ? "" : "&before=" + next));
            items(current).forEach(item -> seen.add(item.get("id").asString()));
            next = current.get("next").isNull() ? null : current.get("next").asString();
        } while (next != null);

        assertThat(seen).hasSize(total).doesNotHaveDuplicates();
        assertThat(seen).isSortedAccordingTo((a, b) -> UUID.fromString(b).compareTo(UUID.fromString(a)));
    }

    @Test
    @DisplayName(
            "ACC-08, SEC-01 : 400 VALIDATION_FAILED pour une limite hors bornes ou un curseur qui n'est pas un UUID")
    void acc08RejectsInvalidParameters() throws Exception {
        TestAccount account = TestAccount.fresh(mvc, mail, "jrn_val");
        for (String query : List.of("limit=51", "limit=0", "before=pas-un-uuid")) {
            events(account, query)
                    .andExpect(status().isBadRequest())
                    .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"));
        }
    }
}

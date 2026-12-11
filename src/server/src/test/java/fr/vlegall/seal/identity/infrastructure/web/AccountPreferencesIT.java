package fr.vlegall.seal.identity.infrastructure.web;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import fr.vlegall.seal.support.AuthClient;
import fr.vlegall.seal.support.RecordingMailSender;
import fr.vlegall.seal.support.SealIntegrationTest;
import jakarta.servlet.http.Cookie;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.MockMvc;

/** ACC-05, ACC-06, ADR 0056 (décision 3) : {@code /api/v1/account/preferences} et {@code /privacy}. */
@SealIntegrationTest
class AccountPreferencesIT {

    private static final String PREFERENCES = "/api/v1/account/preferences";
    private static final String PRIVACY = "/api/v1/account/privacy";

    @Autowired
    private MockMvc mvc;

    @Autowired
    private RecordingMailSender mail;

    @Autowired
    private JdbcClient jdbc;

    private AuthClient client;
    private final String run = UUID.randomUUID().toString().substring(0, 6);

    @BeforeEach
    void setUp() {
        client = new AuthClient(mvc, mail);
    }

    @AfterEach
    void reset() {
        mail.reset();
    }

    private Cookie account(String base) throws Exception {
        return client.verify(client.register(base + run + "@exemple.ca", base + run));
    }

    private static Map<String, Object> preferences() {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("theme", "dark");
        body.put("language", "en");
        body.put("textSize", "large");
        body.put("density", "compact");
        body.put("sendWith", "ctrlEnter");
        body.put("timeFormat", "h12");
        body.put("notifications", Map.of("desktop", true, "sound", false, "preview", true));
        body.put("lockAfterMinutes", 5);
        return body;
    }

    @Test
    @DisplayName("ACC-05 : sans réglage, GET rend les défauts de l'ADR 0056")
    void acc05DefaultsWithoutAnyRow() throws Exception {
        Cookie full = account("defauts");

        mvc.perform(client.from(get(PREFERENCES)).cookie(full))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.theme").value("system"))
                .andExpect(jsonPath("$.language").value("fr"))
                .andExpect(jsonPath("$.textSize").value("normal"))
                .andExpect(jsonPath("$.density").value("comfortable"))
                .andExpect(jsonPath("$.sendWith").value("enter"))
                .andExpect(jsonPath("$.timeFormat").value("h24"))
                .andExpect(jsonPath("$.notifications.desktop").value(false))
                .andExpect(jsonPath("$.notifications.sound").value(true))
                .andExpect(jsonPath("$.notifications.preview").value(false))
                .andExpect(jsonPath("$.lockAfterMinutes").value(15));
        mvc.perform(client.from(get(PRIVACY)).cookie(full))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.invitationPolicy").value("EVERYONE"))
                .andExpect(jsonPath("$.readReceipts").value(true))
                .andExpect(jsonPath("$.typingIndicators").value(true));
    }

    @Test
    @DisplayName("ACC-05 : PUT remplace l'objet entier, le rend, et GET le relit")
    void acc05PutReplacesThePreferences() throws Exception {
        Cookie full = account("remplace");

        mvc.perform(client.unsafe(put(PREFERENCES), full, preferences()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.theme").value("dark"))
                .andExpect(jsonPath("$.lockAfterMinutes").value(5));
        mvc.perform(client.from(get(PREFERENCES)).cookie(full))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.language").value("en"))
                .andExpect(jsonPath("$.textSize").value("large"))
                .andExpect(jsonPath("$.density").value("compact"))
                .andExpect(jsonPath("$.sendWith").value("ctrlEnter"))
                .andExpect(jsonPath("$.timeFormat").value("h12"))
                .andExpect(jsonPath("$.notifications.desktop").value(true))
                .andExpect(jsonPath("$.notifications.sound").value(false))
                .andExpect(jsonPath("$.notifications.preview").value(true))
                .andExpect(jsonPath("$.lockAfterMinutes").value(5));
    }

    @Test
    @DisplayName("ACC-05, QA-05 : valeur hors liste, champ inconnu ou absent : 400 VALIDATION_FAILED, rien n'est écrit")
    void acc05RejectsInvalidBodies() throws Exception {
        Cookie full = account("invalide");
        Map<String, Object> rose = preferences();
        rose.put("theme", "rose");
        Map<String, Object> ten = preferences();
        ten.put("lockAfterMinutes", 10);
        Map<String, Object> unknown = preferences();
        unknown.put("fontFamily", "Comic Sans");
        Map<String, Object> missing = preferences();
        missing.remove("density");
        Map<String, Object> badNotifications = preferences();
        badNotifications.put("notifications", Map.of("desktop", true, "sound", false));

        for (Map<String, Object> body : List.of(rose, ten, unknown, missing, badNotifications)) {
            mvc.perform(client.unsafe(put(PREFERENCES), full, body))
                    .andExpect(status().isBadRequest())
                    .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"));
        }
        mvc.perform(client.from(get(PREFERENCES)).cookie(full))
                .andExpect(jsonPath("$.theme").value("system"));
    }

    @Test
    @DisplayName("ACC-05, ACC-06, CDC 14.2 : une valeur d'un autre type n'est jamais convertie : 400 VALIDATION_FAILED")
    void acc05ScalarsAreNeverCoerced() throws Exception {
        Cookie full = account("coerce");
        List<Map<String, Object>> bodies = new ArrayList<>();
        for (Object lock : List.of("5", 5.9, 1.5, 15.0)) {
            Map<String, Object> body = preferences();
            body.put("lockAfterMinutes", lock);
            bodies.add(body);
        }
        for (Object flag : List.of(0, 1, "true", "false")) {
            Map<String, Object> body = preferences();
            body.put("notifications", Map.of("desktop", flag, "sound", false, "preview", true));
            bodies.add(body);
        }
        Map<String, Object> numericTheme = preferences();
        numericTheme.put("theme", 1);
        bodies.add(numericTheme);
        for (Map<String, Object> body : bodies) {
            mvc.perform(client.unsafe(put(PREFERENCES), full, body))
                    .andExpect(status().isBadRequest())
                    .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"));
        }

        for (Map<String, Object> body : List.<Map<String, Object>>of(
                Map.of("invitationPolicy", 1, "readReceipts", false, "typingIndicators", false),
                Map.of("invitationPolicy", "NOBODY", "readReceipts", 0, "typingIndicators", false),
                Map.of("invitationPolicy", "NOBODY", "readReceipts", false, "typingIndicators", "false"))) {
            mvc.perform(client.unsafe(put(PRIVACY), full, body))
                    .andExpect(status().isBadRequest())
                    .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"));
        }
        mvc.perform(client.from(get(PRIVACY)).cookie(full))
                .andExpect(jsonPath("$.invitationPolicy").value("EVERYONE"))
                .andExpect(jsonPath("$.readReceipts").value(true));
        mvc.perform(client.from(get(PREFERENCES)).cookie(full))
                .andExpect(jsonPath("$.lockAfterMinutes").value(15))
                .andExpect(jsonPath("$.notifications.desktop").value(false));
    }

    @Test
    @DisplayName(
            "ACC-06, section 14 : une clé en double ou un champ inconnu dans la confidentialité : 400 VALIDATION_FAILED")
    void acc06RejectsDuplicateAndUnknownKeys() throws Exception {
        Cookie full = account("double");
        String token = client.csrfToken(full);
        for (String json : List.of(
                "{\"invitationPolicy\":\"EVERYONE\",\"invitationPolicy\":\"NOBODY\",\"readReceipts\":true,"
                        + "\"typingIndicators\":true}",
                "{\"invitationPolicy\":\"NOBODY\",\"readReceipts\":true,\"typingIndicators\":true,\"admin\":true}",
                "{\"invitationPolicy\":\"NOBODY\",\"readReceipts\":true}")) {
            mvc.perform(client.from(put(PRIVACY))
                            .cookie(full, new Cookie(AuthClient.CSRF_COOKIE, token))
                            .header(AuthClient.CSRF_HEADER, token)
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(json))
                    .andExpect(status().isBadRequest())
                    .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"));
        }
        mvc.perform(client.from(get(PRIVACY)).cookie(full))
                .andExpect(jsonPath("$.invitationPolicy").value("EVERYONE"));
    }

    @Test
    @DisplayName("ACC-05 : une ligne créée par la confidentialité rend les préférences par défaut ; une valeur stockée"
            + " hors liste ne reprend que son propre défaut")
    void acc05StoredValuesFallBackFieldByField() throws Exception {
        Cookie full = account("repli");
        mvc.perform(client.unsafe(
                        put(PRIVACY),
                        full,
                        Map.of("invitationPolicy", "NOBODY", "readReceipts", true, "typingIndicators", true)))
                .andExpect(status().isOk());
        mvc.perform(client.from(get(PREFERENCES)).cookie(full))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.theme").value("system"))
                .andExpect(jsonPath("$.lockAfterMinutes").value(15));

        mvc.perform(client.unsafe(put(PREFERENCES), full, preferences())).andExpect(status().isOk());
        jdbc.sql("UPDATE user_settings SET preferences = jsonb_set(jsonb_set(preferences, '{theme}', '\"rose\"'),"
                        + " '{notifications,sound}', '\"oui\"') WHERE user_id = (SELECT id FROM users WHERE username"
                        + " = :username)")
                .param("username", "repli" + run)
                .update();

        mvc.perform(client.from(get(PREFERENCES)).cookie(full))
                .andExpect(jsonPath("$.theme").value("system"))
                .andExpect(jsonPath("$.language").value("en"))
                .andExpect(jsonPath("$.notifications.sound").value(true))
                .andExpect(jsonPath("$.notifications.preview").value(true))
                .andExpect(jsonPath("$.lockAfterMinutes").value(5));
    }

    @Test
    @DisplayName("ACC-06 : PUT de la confidentialité, relu par GET ; une politique inconnue est refusée")
    void acc06PutPrivacy() throws Exception {
        Cookie full = account("prive");

        mvc.perform(client.unsafe(
                        put(PRIVACY),
                        full,
                        Map.of("invitationPolicy", "NOBODY", "readReceipts", false, "typingIndicators", false)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.invitationPolicy").value("NOBODY"));
        mvc.perform(client.from(get(PRIVACY)).cookie(full))
                .andExpect(jsonPath("$.invitationPolicy").value("NOBODY"))
                .andExpect(jsonPath("$.readReceipts").value(false))
                .andExpect(jsonPath("$.typingIndicators").value(false));
        // Les préférences et la confidentialité partagent la ligne : l'une n'écrase pas l'autre.
        mvc.perform(client.unsafe(put(PREFERENCES), full, preferences())).andExpect(status().isOk());
        mvc.perform(client.from(get(PRIVACY)).cookie(full))
                .andExpect(jsonPath("$.invitationPolicy").value("NOBODY"));

        mvc.perform(client.unsafe(
                        put(PRIVACY),
                        full,
                        Map.of("invitationPolicy", "FRIENDS", "readReceipts", true, "typingIndicators", true)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"));
    }

    @Test
    @DisplayName("QA-05 : 401 sans session, 403 sans jeton CSRF, 403 pour une session restreinte")
    void qa05AccessRules() throws Exception {
        var pending = client.register("restreint" + run + "@exemple.ca", "restreint" + run);

        for (String path : new String[] {PREFERENCES, PRIVACY}) {
            mvc.perform(client.from(get(path)))
                    .andExpect(status().isUnauthorized())
                    .andExpect(jsonPath("$.code").value("UNAUTHENTICATED"));
            mvc.perform(client.from(get(path)).cookie(pending.session()))
                    .andExpect(status().isForbidden())
                    .andExpect(jsonPath("$.code").value("FORBIDDEN"));
        }
        // Jeton CSRF valide, sans session : la requête non sûre est refusée 401, pas 403.
        mvc.perform(client.unsafe(put(PREFERENCES), null, preferences()))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("UNAUTHENTICATED"));
        mvc.perform(client.unsafe(
                        put(PRIVACY),
                        null,
                        Map.of("invitationPolicy", "NOBODY", "readReceipts", false, "typingIndicators", false)))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("UNAUTHENTICATED"));
        Cookie full = client.verify(pending);
        mvc.perform(client.from(put(PREFERENCES))
                        .cookie(full)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{}"))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));
        mvc.perform(client.from(put(PRIVACY))
                        .cookie(full)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{}"))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));
    }
}

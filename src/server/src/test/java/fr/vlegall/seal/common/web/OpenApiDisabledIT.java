package fr.vlegall.seal.common.web;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import fr.vlegall.seal.support.RecordingMailSender;
import fr.vlegall.seal.support.SealIntegrationTest;
import fr.vlegall.seal.support.TestAccount;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;

/**
 * API-03, ADR 0057 (décisions 5 et 13, Q2) : hors développement, springdoc est désactivé ({@code application.yaml}) ;
 * la route répond alors 401 sans session et 404 à une session complète. Un second contexte, le seul moyen d'éprouver
 * la configuration de déploiement à l'exécution.
 */
@SealIntegrationTest
@TestPropertySource(properties = "springdoc.api-docs.enabled=false")
@DisplayName("API-03 : hors développement, la spécification OpenAPI n'est pas servie")
class OpenApiDisabledIT {

    @Autowired
    private MockMvc mvc;

    @Autowired
    private RecordingMailSender mail;

    @Test
    @DisplayName("API-03 : sans session, 401")
    void api03AnonymousIsRefused() throws Exception {
        mvc.perform(get("/v3/api-docs").secure(true))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("UNAUTHENTICATED"));
    }

    @Test
    @DisplayName("API-03 : avec une session complète, la route n'existe pas (404)")
    void api03ActiveAccountFindsNothing() throws Exception {
        TestAccount reader = TestAccount.fresh(mvc, mail, "oapioff");
        for (String path : new String[] {"/v3/api-docs", "/v3/api-docs/swagger-config"}) {
            mvc.perform(reader.safe(get(path)))
                    .andExpect(status().isNotFound())
                    .andExpect(jsonPath("$.code").value("NOT_FOUND"));
        }
    }
}

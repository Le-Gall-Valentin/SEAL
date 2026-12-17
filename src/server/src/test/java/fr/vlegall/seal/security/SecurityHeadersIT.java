package fr.vlegall.seal.security;

import static org.hamcrest.Matchers.containsString;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import fr.vlegall.seal.support.SealIntegrationTest;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;

@SealIntegrationTest
class SecurityHeadersIT {

    /** Valeur exacte de la section 12.3 du CDC (avec Trusted Types, TRN-22), recopiée plutôt que recalculée. */
    private static final String CSP = "default-src 'none'; script-src 'self'; style-src 'self'; "
            + "img-src 'self' data: blob:; font-src 'self'; connect-src 'self' wss://localhost:8443; "
            + "manifest-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'; object-src 'none'; "
            + "require-trusted-types-for 'script'; trusted-types 'none'";

    @Autowired
    private MockMvc mvc;

    private static void expectSecurityHeaders(ResultActions result) throws Exception {
        result.andExpect(header().string("Content-Security-Policy", CSP))
                // TRN-22 : Trusted Types appliqué ; le mode rapport n'a plus lieu d'être.
                .andExpect(header().doesNotExist("Content-Security-Policy-Report-Only"))
                .andExpect(header().string("Strict-Transport-Security", "max-age=300"))
                .andExpect(header().string("X-Content-Type-Options", "nosniff"))
                .andExpect(header().string("Referrer-Policy", "no-referrer"))
                .andExpect(header().string(
                                "Permissions-Policy",
                                // KEY-53, ADR 0059 : la caméra, pour lire le QR d'une empreinte, à SEAL seul.
                                "camera=(self), microphone=(), geolocation=(), payment=(), usb=()"))
                .andExpect(header().string("Cross-Origin-Opener-Policy", "same-origin"))
                .andExpect(header().string("Cross-Origin-Resource-Policy", "same-origin"))
                // QA-09, ADR 0058 : la page ne charge que des ressources de même origine (TRN-21).
                .andExpect(header().string("Cross-Origin-Embedder-Policy", "require-corp"))
                .andExpect(header().string("X-Frame-Options", "DENY"))
                .andExpect(header().string("Cache-Control", containsString("no-store")));
    }

    @Test
    @DisplayName("TRN-20, TRN-22 : la page du client porte tous les en-têtes de la section 12.3, Trusted Types compris")
    void trn20ClientPageCarriesTheSecurityHeaders() throws Exception {
        expectSecurityHeaders(mvc.perform(get("/").secure(true)));
    }

    @Test
    @DisplayName("TRN-20, TRN-22 : une réponse refusée porte aussi les en-têtes, Trusted Types compris")
    void trn20RefusedResponseCarriesTheSecurityHeaders() throws Exception {
        expectSecurityHeaders(mvc.perform(get("/api/v1/unknown").secure(true)).andExpect(status().isUnauthorized()));
    }

    @ParameterizedTest
    // /ws n'y figure pas : au lot 4, sa poignée de main refusera en 403 (TRN-11), pas en 401.
    @ValueSource(strings = {"/api/v1/unknown", "/actuator/env"})
    @DisplayName(
            "A01, QA-05 : toute route non ouverte explicitement est refusée, 401 sans session, 403 sans jeton CSRF")
    void everyRouteNotExplicitlyOpenedIsDenied(String path) throws Exception {
        mvc.perform(get(path).secure(true))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("UNAUTHENTICATED"));
        mvc.perform(post(path).secure(true))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));
    }
}

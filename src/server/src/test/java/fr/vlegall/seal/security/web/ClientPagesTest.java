package fr.vlegall.seal.security.web;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

/** ADR 0061 (décision 5) : ce qu'est une adresse de page. */
class ClientPagesTest {

    @ParameterizedTest
    @ValueSource(
            strings = {
                "/x",
                "/amis/",
                "/Amis",
                "/a/b/c",
                "/connexion/",
                "/param%C3%A8tres",
                "/amis/%C3%A9t%C3%A9/x",
                "/a/b.c/d"
            })
    @DisplayName("ADR 0061 (décision 5), TRN-02 : une adresse sans fichier ni préfixe réservé est une page")
    void adr0061PageAddresses(String path) {
        assertThat(ClientPages.isPage(path)).isTrue();
    }

    @ParameterizedTest
    @ValueSource(
            strings = {
                "/",
                "",
                "x",
                "/api",
                "/api/v1/x",
                "/assets/a",
                "/actuator/health",
                "/login/oauth2/code/github",
                "/oauth2/authorization/github",
                "/ws",
                "/error",
                "/favicon.svg",
                "/amis/x.js",
                "/a//b",
                "/a/%2e%2e/b",
                "/.env",
                "/v3/api-docs",
                "/swagger-ui/index",
                "/amis/jean.dupont",
                "/%61pi/v1/auth/me",
                "/a/%2F/b",
                "/a/%5C/b",
                "/a/%00",
                "/a/%zz",
                "/a/%25",
                "/a/%C3",
                "/a/../b",
                "/a/./b",
                "/a/%2E/b"
            })
    @DisplayName(
            "ADR 0061 (décision 5), A01 : l'API, un fichier, un segment vide, mal encodé ou qui décode un séparateur ne sont jamais des pages")
    void a01NonPageAddresses(String path) {
        assertThat(ClientPages.isPage(path)).isFalse();
    }

    @Test
    @DisplayName("SEC-01 : une adresse de plus de 512 caractères n'est pas une page")
    void sec01OverlongAddressIsNotAPage() {
        assertThat(ClientPages.isPage("/" + "a".repeat(600))).isFalse();
    }
}

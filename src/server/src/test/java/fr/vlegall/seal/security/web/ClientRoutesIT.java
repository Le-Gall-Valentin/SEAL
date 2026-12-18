package fr.vlegall.seal.security.web;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.request;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.forwardedUrl;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import fr.vlegall.seal.support.AuthClient;
import fr.vlegall.seal.support.RecordingMailSender;
import fr.vlegall.seal.support.SealIntegrationTest;
import jakarta.servlet.http.Cookie;
import java.net.URI;
import java.util.List;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpMethod;
import org.springframework.test.web.servlet.MockMvc;

/**
 * ADR 0024 (point 5), ADR 0061 (décision 5) : le serveur renvoie le client pour les adresses de pages lues par GET,
 * jamais pour l'API, un fichier ou l'administration.
 */
@SealIntegrationTest
class ClientRoutesIT {

    private static final String INDEX = "/index.html";

    @Autowired
    private MockMvc mvc;

    @Autowired
    private RecordingMailSender mail;

    @AfterEach
    void resetMail() {
        mail.reset();
    }

    @ParameterizedTest
    @ValueSource(
            strings = {
                "/connexion",
                "/inscription",
                "/verification-courriel",
                "/mot-de-passe/oublie",
                "/mot-de-passe/nouveau",
                "/inscription/identifiant",
                "/parametres",
                "/amis",
                "/amis?onglet=invitations",
                "/double-authentification"
            })
    @DisplayName(
            "AUTH-70, TRN-20, FRD-10, ADR 0034, ADR 0038 : chaque écran de l'authentification, Paramètres et Amis, rend le client"
                    + " à un anonyme,"
                    + " avec la CSP")
    void auth70Frd10EachScreenAddressServesTheClient(String path) throws Exception {
        mvc.perform(get(path).secure(true))
                .andExpect(status().isOk())
                .andExpect(forwardedUrl(INDEX))
                .andExpect(header().exists("Content-Security-Policy"));
    }

    @Test
    @DisplayName("AUTH-16 : une session restreinte ou complète reçoit aussi le client, sans donnée")
    void auth16AnySessionReceivesTheClient() throws Exception {
        AuthClient client = new AuthClient(mvc, mail);
        AuthClient.Registered account = client.register("ecrans@exemple.ca", "ecrans");
        Cookie restricted = account.session();
        Cookie full = client.verify(account);

        mvc.perform(get("/verification-courriel").secure(true).cookie(restricted))
                .andExpect(status().isOk())
                .andExpect(forwardedUrl(INDEX));
        mvc.perform(get("/connexion").secure(true).cookie(full))
                .andExpect(status().isOk())
                .andExpect(forwardedUrl(INDEX));
        mvc.perform(get("/nimporte/quoi").secure(true).cookie(full))
                .andExpect(status().isOk())
                .andExpect(forwardedUrl(INDEX));
        // ADR 0061 (décision 5) : un fichier inconnu hors du premier segment reste refusé, jamais le client.
        mvc.perform(get("/amis/x.js").secure(true).cookie(full))
                .andExpect(status().isForbidden())
                .andExpect(forwardedUrl(null));
    }

    @ParameterizedTest
    @ValueSource(strings = {"/param%C3%A8tres", "/amis/%C3%A9t%C3%A9/x"})
    @DisplayName("ADR 0061 (décision 5), TRN-02 : une adresse de page accentuée rend aussi le client")
    void adr0061AccentedPageAddressesServeTheClient(String path) throws Exception {
        mvc.perform(get(URI.create(path)).secure(true))
                .andExpect(status().isOk())
                .andExpect(forwardedUrl(INDEX))
                .andExpect(header().exists("Content-Security-Policy"));
    }

    @ParameterizedTest
    @ValueSource(
            strings = {
                "/connexionx",
                "/connexion/",
                "/Connexion",
                "/mot-de-passe",
                "/mot-de-passe/oublie/x",
                "/amis/",
                "/amis/invitations",
                "/a/b/c"
            })
    @DisplayName(
            "ADR 0061 (décision 5), TRN-02 : une adresse de page inconnue rend le client, avec la CSP, sans donnée")
    void adr0061UnknownPageAddressesServeTheClient(String path) throws Exception {
        mvc.perform(get(path).secure(true))
                .andExpect(status().isOk())
                .andExpect(forwardedUrl(INDEX))
                .andExpect(header().exists("Content-Security-Policy"));
    }

    @ParameterizedTest
    @ValueSource(
            strings = {
                "/api/v1/inconnu",
                "/api",
                "/fichier.txt",
                "/amis/x.js",
                "/actuator/env",
                "/.env",
                "/error/x",
                "/v3/api-docs"
            })
    @DisplayName("ADR 0061 (décision 5), A01 : l'API, un fichier ou l'administration ne rendent jamais le client")
    void a01NonPageAddressesAreStillDenied(String path) throws Exception {
        mvc.perform(get(path).secure(true))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("UNAUTHENTICATED"))
                .andExpect(forwardedUrl(null));
    }

    @ParameterizedTest
    @ValueSource(strings = {"/connexion", "/mot-de-passe/nouveau", "/nimporte/quoi"})
    @DisplayName("A01 : un POST, même avec son jeton CSRF, n'est pas servi")
    void a01PostIsNotServed(String path) throws Exception {
        AuthClient client = new AuthClient(mvc, mail);
        mvc.perform(client.unsafe(post(path), null, null))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("UNAUTHENTICATED"))
                .andExpect(forwardedUrl(null));
    }

    @ParameterizedTest
    @ValueSource(strings = {"HEAD", "OPTIONS"})
    @DisplayName("A01 : les écrans ne se lisent que par GET ; HEAD et OPTIONS restent refusés en 401")
    void a01OnlyGetServesTheScreens(String method) throws Exception {
        for (String path : List.of("/connexion", "/nimporte/quoi")) {
            mvc.perform(request(HttpMethod.valueOf(method), path).secure(true))
                    .andExpect(status().isUnauthorized())
                    .andExpect(forwardedUrl(null));
        }
    }
}

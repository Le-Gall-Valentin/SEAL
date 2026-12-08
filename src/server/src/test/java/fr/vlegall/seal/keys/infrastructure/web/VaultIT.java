package fr.vlegall.seal.keys.infrastructure.web;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.contains;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import fr.vlegall.seal.keys.domain.model.Vault;
import fr.vlegall.seal.support.AuthClient;
import fr.vlegall.seal.support.MutableClock;
import fr.vlegall.seal.support.ProtocolVectors;
import fr.vlegall.seal.support.Race;
import fr.vlegall.seal.support.RecordingMailSender;
import fr.vlegall.seal.support.SealIntegrationTest;
import jakarta.servlet.http.Cookie;
import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/** KEY-32, KEY-33, QA-05 : coffre opaque, versionné, du seul compte de la session (ADR 0025, point 6). */
@SealIntegrationTest
class VaultIT {

    private static final String VAULT = "/api/v1/keys/vault";
    private static final String RECOVERY = "/api/v1/keys/vault/recovery";
    private static final String RECOVERY_DATE = "recoveryKeyCreatedAt";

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

    private ResultActions regenerate(KeysTestClient account, Cookie session, Map<String, Object> body)
            throws Exception {
        return mvc.perform(account.client.unsafe(put(RECOVERY), session, body));
    }

    /** AUTH-55 : la session renouvelée par {@code /auth/reauth}, en mode sudo pour 10 minutes (ADR 0034). */
    private Cookie reauthenticated(KeysTestClient account) throws Exception {
        return AuthClient.sessionOf(mvc.perform(account.client.unsafe(
                        post("/api/v1/auth/reauth"), account.session, Map.of("password", AuthClient.PASSWORD)))
                .andExpect(status().isNoContent())
                .andReturn());
    }

    /** Après {@code /auth/reauth}, seule la session renouvelée vaut. */
    private ResultActions read(KeysTestClient account, Cookie session) throws Exception {
        return mvc.perform(account.client.from(get(VAULT)).cookie(session));
    }

    private Instant recoveryDate(KeysTestClient account, Cookie session) throws Exception {
        return Instant.parse(AuthClient.body(
                        read(account, session).andExpect(status().isOk()).andReturn())
                .get(RECOVERY_DATE)
                .asString());
    }

    /** L'horloge du contexte suit l'heure réelle : une date écrite tombe entre deux lectures, à la microseconde. */
    private Instant now() {
        return clock.instant().truncatedTo(ChronoUnit.MICROS);
    }

    private static Map<String, Object> vault(long version, int blobBytes, int marker) {
        return KeysTestClient.vault(version, blobBytes, marker);
    }

    private ResultActions save(KeysTestClient account, Map<String, Object> body) throws Exception {
        return mvc.perform(account.client.unsafe(put(VAULT), account.session, body));
    }

    private ResultActions read(KeysTestClient account) throws Exception {
        return mvc.perform(account.client.from(get(VAULT)).cookie(account.session));
    }

    @Test
    @DisplayName("KEY-33 : sans coffre, 404 KEY_NOT_FOUND ; après le premier PUT, le coffre se relit à l'identique")
    void key33VaultIsAbsentThenReadBack() throws Exception {
        KeysTestClient account = KeysTestClient.account(mvc, mail, "coffre_relu");
        read(account)
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("KEY_NOT_FOUND"));

        save(account, vault(1, 100, 7)).andExpect(status().isNoContent());

        read(account)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.vaultVersion").value(1))
                .andExpect(jsonPath("$.blob").value(vault(1, 100, 7).get("blob")))
                .andExpect(jsonPath("$.wrappedVdk").value(vault(1, 100, 7).get("wrappedVdk")));
    }

    /** La charge d'un vecteur, envoyée telle quelle. */
    private static Map<String, Object> asBody(JsonNode payload) {
        return JsonMapper.shared().convertValue(payload, new TypeReference<Map<String, Object>>() {});
    }

    /** Les champs du coffre relus, sans la date de la clé de récupération, que le serveur pose (ADR 0054). */
    private Map<String, Object> readBack(KeysTestClient account) throws Exception {
        return readBack(account, account.session);
    }

    private Map<String, Object> readBack(KeysTestClient account, Cookie session) throws Exception {
        Map<String, Object> body = asBody(AuthClient.body(
                read(account, session).andExpect(status().isOk()).andReturn()));
        assertThat(body).containsKey(RECOVERY_DATE);
        body.remove(RECOVERY_DATE);
        return body;
    }

    @Test
    @DisplayName("KEY-32, QA-02 : la charge de vault.json passe telle quelle les bornes du serveur, et le GET la rend"
            + " entière à l'identique")
    void key32VectorPayloadIsAcceptedAndReadBackUnchanged() throws Exception {
        // ADR 0027, point 4 : le coffre qu'écrit le client passe les bornes de l'ADR 0025 (point 6).
        Map<String, Object> body = asBody(ProtocolVectors.vault().section("payload"));
        KeysTestClient account = KeysTestClient.account(mvc, mail, "coffre_vecteur");

        save(account, body).andExpect(status().isNoContent());

        assertThat(readBack(account)).isEqualTo(body);
    }

    @Test
    @DisplayName("KEY-35 : la régénération remplace chacun des champs du coffre, relus à l'identique")
    void key35RegenerationReplacesEveryField() throws Exception {
        // Champs distincts et non nuls (vault.json) : une colonne permutée à l'UPDATE, nonceK pour nonceB, se verrait.
        Map<String, Object> next = asBody(ProtocolVectors.vault().section("payload"));
        next.put("vaultVersion", 2);
        KeysTestClient account = KeysTestClient.account(mvc, mail, "coffre_suivant");
        save(account, vault(1, 64, 1)).andExpect(status().isNoContent());
        Cookie sudo = reauthenticated(account);

        regenerate(account, sudo, next).andExpect(status().isNoContent());

        assertThat(readBack(account, sudo)).isEqualTo(next);
    }

    @Test
    @DisplayName("KEY-32, KEY-35, ADR 0054 (décision 15) : la rotation garde l'enveloppe ; un sel, un nonceK ou une VDK"
            + " enveloppée neufs donnent 409 VAULT_VERSION_CONFLICT, sans rien écrire ni journaliser")
    void key32RotationKeepsTheEnvelope() throws Exception {
        KeysTestClient account = KeysTestClient.account(mvc, mail, "coffre_enveloppe");
        Map<String, Object> first = asBody(ProtocolVectors.vault().section("payload"));
        save(account, first).andExpect(status().isNoContent());
        Instant created = recoveryDate(account, account.session);
        clock.advance(Duration.ofHours(1));

        for (String field : List.of("salt", "nonceK", "wrappedVdk")) {
            Map<String, Object> next =
                    asBody(ProtocolVectors.vault().section("nextVersion").get("payload"));
            next.put(field, vault(2, 64, 2).get(field));
            save(account, next)
                    .andExpect(status().isConflict())
                    .andExpect(jsonPath("$.code").value("VAULT_VERSION_CONFLICT"));
        }

        assertThat(readBack(account)).isEqualTo(first);
        assertThat(recoveryDate(account, account.session)).isEqualTo(created);
        assertThat(regenerations(account)).isZero();
    }

    @Test
    @DisplayName("KEY-32, KEY-35, A06 : six régénérations et six rotations simultanées de la version 2, une seule"
            + " écrit ; la date et le journal suivent la gagnante")
    void key35RegenerationAndRotationRaceLetsOneThrough() throws Exception {
        KeysTestClient account = KeysTestClient.account(mvc, mail, "coffre_course_rk");
        save(account, asBody(ProtocolVectors.vault().section("payload"))).andExpect(status().isNoContent());
        Instant created = recoveryDate(account, account.session);
        clock.advance(Duration.ofHours(1));
        Cookie sudo = reauthenticated(account);
        Map<String, Object> rotation =
                asBody(ProtocolVectors.vault().section("nextVersion").get("payload"));
        List<MockHttpServletRequestBuilder> requests = new ArrayList<>();
        for (int i = 0; i < 6; i++) {
            requests.add(account.client.unsafe(put(RECOVERY), sudo, vault(2, 64, i)));
            requests.add(account.client.unsafe(put(VAULT), sudo, rotation));
        }

        List<Integer> statuses = Race.run(
                requests.size(),
                index -> mvc.perform(requests.get(index))
                        .andReturn()
                        .getResponse()
                        .getStatus());

        assertThat(statuses)
                .containsOnly(204, 409)
                .filteredOn(code -> code == 204)
                .hasSize(1);
        boolean regenerated = statuses.indexOf(204) % 2 == 0;
        assertThat(regenerations(account)).isEqualTo(regenerated ? 1 : 0);
        Instant date = recoveryDate(account, sudo);
        if (regenerated) {
            assertThat(date).isAfter(created);
        } else {
            assertThat(date).isEqualTo(created);
        }
    }

    /** SEC-20 : nombre d'événements RECOVERY_KEY_REGENERATED du compte. */
    private long regenerations(KeysTestClient account) {
        return jdbc.sql("SELECT count(*) FROM security_events WHERE user_id = :user"
                        + " AND type = 'RECOVERY_KEY_REGENERATED'")
                .param("user", account.id)
                .query(Long.class)
                .single();
    }

    @Test
    @DisplayName("KEY-32, QA-02 : la version 2 de vault.json suit la version 1 et se relit à l'identique"
            + " (PROTOCOL.md 5.5)")
    void key32VectorNextVersionFollowsTheFirst() throws Exception {
        Map<String, Object> first = asBody(ProtocolVectors.vault().section("payload"));
        Map<String, Object> next =
                asBody(ProtocolVectors.vault().section("nextVersion").get("payload"));
        KeysTestClient account = KeysTestClient.account(mvc, mail, "coffre_version_2");
        save(account, first).andExpect(status().isNoContent());

        save(account, next).andExpect(status().isNoContent());

        assertThat(readBack(account)).isEqualTo(next);
        assertThat(next).containsEntry("vaultVersion", 2);
        save(account, first)
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("VAULT_VERSION_CONFLICT"));
    }

    @Test
    @DisplayName("KEY-32 : seule la version qui suit l'enregistrée passe ; un rejeu ou un saut donne 409")
    void key32OnlyTheNextVersionIsAccepted() throws Exception {
        KeysTestClient account = KeysTestClient.account(mvc, mail, "coffre_version");
        save(account, vault(1, 64, 1)).andExpect(status().isNoContent());

        save(account, vault(1, 64, 2))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("VAULT_VERSION_CONFLICT"));
        save(account, vault(3, 64, 3)).andExpect(status().isConflict());
        save(account, vault(2, 64, 4)).andExpect(status().isNoContent());
        save(account, vault(2, 64, 5)).andExpect(status().isConflict());

        read(account)
                .andExpect(jsonPath("$.vaultVersion").value(2))
                .andExpect(jsonPath("$.blob").value(vault(2, 64, 4).get("blob")));
    }

    @Test
    @DisplayName("A01 : chaque compte n'atteint que son propre coffre, aucun identifiant dans l'URL")
    void a01EachAccountReachesOnlyItsVault() throws Exception {
        KeysTestClient owner = KeysTestClient.account(mvc, mail, "coffre_proprio");
        KeysTestClient other = KeysTestClient.account(mvc, mail, "coffre_autre");
        save(owner, vault(1, 64, 9)).andExpect(status().isNoContent());

        read(other).andExpect(status().isNotFound());
        save(other, vault(2, 64, 8)).andExpect(status().isConflict());
        read(owner).andExpect(jsonPath("$.blob").value(vault(1, 64, 9).get("blob")));
    }

    @Test
    @DisplayName(
            "SEC-01, ADR 0025 : blob hors de 16 octets à 32 Kio ou version nulle donnent 400, corps de plus de 64 Kio 413")
    void sec01SizesAreBounded() throws Exception {
        KeysTestClient account = KeysTestClient.account(mvc, mail, "coffre_tailles");
        Map<String, Object> huge = vault(1, 16, 0);
        huge.put("blob", "A".repeat(70_000));

        save(account, vault(1, Vault.MAX_BLOB_BYTES + 1, 0))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fields", contains("blob")));
        save(account, vault(1, 15, 0))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fields", contains("blob")));
        save(account, vault(0, 16, 0))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fields", contains("vaultVersion")));
        save(account, huge)
                .andExpect(status().isContentTooLarge())
                .andExpect(jsonPath("$.code").value("REQUEST_REJECTED"));
        save(account, vault(1, Vault.MAX_BLOB_BYTES, 0)).andExpect(status().isNoContent());
    }

    @Test
    @DisplayName("SEC-01 : un champ inconnu donne 400 VALIDATION_FAILED, sans rien écrire")
    void sec01UnknownFieldIsRefused() throws Exception {
        KeysTestClient account = KeysTestClient.account(mvc, mail, "coffre_champ");
        Map<String, Object> extra = vault(1, 16, 0);
        extra.put("userId", account.id.toString());

        save(account, extra)
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"));
        read(account).andExpect(status().isNotFound());
    }

    @Test
    @DisplayName("QA-05 : sans session 401, sans jeton CSRF 403, en session restreinte 403")
    void qa05AccessIsChecked() throws Exception {
        AuthClient client = new AuthClient(mvc, mail);
        Cookie restricted = client.register("coffre_restreint@exemple.ca", "coffre_restreint")
                .session();
        KeysTestClient account = KeysTestClient.account(mvc, mail, "coffre_csrf");

        mvc.perform(client.from(get(VAULT))).andExpect(status().isUnauthorized());
        mvc.perform(client.unsafe(put(VAULT), null, vault(1, 16, 0)))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("UNAUTHENTICATED"));
        mvc.perform(client.from(get(VAULT)).cookie(restricted))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));
        mvc.perform(client.from(put(VAULT)).cookie(account.session))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));
    }

    @Test
    @DisplayName("KEY-32, A06 : douze premiers coffres simultanés, un seul écrit ; les autres reçoivent 409")
    void key32ConcurrentWritesLetOneThrough() throws Exception {
        KeysTestClient account = KeysTestClient.account(mvc, mail, "coffre_course");
        List<MockHttpServletRequestBuilder> requests = new ArrayList<>();
        for (int i = 0; i < 12; i++) {
            requests.add(account.unsafe(put(VAULT), vault(1, 16, i)));
        }

        List<Integer> statuses = Race.run(
                requests.size(),
                index -> mvc.perform(requests.get(index))
                        .andReturn()
                        .getResponse()
                        .getStatus());

        assertThat(statuses)
                .containsOnly(204, 409)
                .filteredOn(code -> code == 204)
                .hasSize(1);
        read(account)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.vaultVersion").value(1));
    }

    @Test
    @DisplayName("KEY-35, AUTH-55 : hors du mode sudo, 403 REAUTH_REQUIRED sans rien écrire ; après /reauth, 204 et la"
            + " version suivante")
    void key35RegenerationNeedsSudo() throws Exception {
        KeysTestClient account = KeysTestClient.account(mvc, mail, "rk_sudo");
        save(account, vault(1, 64, 1)).andExpect(status().isNoContent());
        clock.advance(Duration.ofMinutes(10));

        regenerate(account, account.session, vault(2, 64, 2))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("REAUTH_REQUIRED"));
        read(account).andExpect(jsonPath("$.vaultVersion").value(1));

        Cookie sudo = reauthenticated(account);
        regenerate(account, sudo, vault(2, 64, 2)).andExpect(status().isNoContent());
        read(account, sudo)
                .andExpect(jsonPath("$.vaultVersion").value(2))
                .andExpect(jsonPath("$.blob").value(vault(2, 64, 2).get("blob")));
    }

    @Test
    @DisplayName("KEY-35 : en mode sudo, une version qui ne suit pas donne 409 VAULT_VERSION_CONFLICT ; sans coffre,"
            + " 404 KEY_NOT_FOUND ; rien n'est écrit")
    void key35RefusalsWriteNothing() throws Exception {
        KeysTestClient empty = KeysTestClient.account(mvc, mail, "rk_sans_coffre");
        Cookie emptySudo = reauthenticated(empty);
        regenerate(empty, emptySudo, vault(1, 64, 1))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("KEY_NOT_FOUND"));
        read(empty, emptySudo).andExpect(status().isNotFound());

        KeysTestClient account = KeysTestClient.account(mvc, mail, "rk_version");
        save(account, vault(1, 64, 1)).andExpect(status().isNoContent());
        Cookie sudo = reauthenticated(account);
        regenerate(account, sudo, vault(1, 64, 2))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("VAULT_VERSION_CONFLICT"));
        regenerate(account, sudo, vault(3, 64, 3)).andExpect(status().isConflict());
        read(account, sudo)
                .andExpect(jsonPath("$.vaultVersion").value(1))
                .andExpect(jsonPath("$.blob").value(vault(1, 64, 1).get("blob")));
    }

    @Test
    @DisplayName("KEY-35, ADR 0054 (décision 3) : la date de la clé de récupération est posée à la création du coffre,"
            + " gardée par la rotation et reposée par la régénération")
    void key35RecoveryKeyDateFollowsOnlyNewRecoveryKeys() throws Exception {
        KeysTestClient account = KeysTestClient.account(mvc, mail, "rk_date");
        Instant beforeCreation = now();
        save(account, vault(1, 64, 1)).andExpect(status().isNoContent());
        Instant created = recoveryDate(account, account.session);
        assertThat(created).isBetween(beforeCreation, now());

        clock.advance(Duration.ofHours(2));
        save(account, vault(2, 64, 2)).andExpect(status().isNoContent());
        assertThat(recoveryDate(account, account.session)).isEqualTo(created);

        Cookie sudo = reauthenticated(account);
        Instant beforeRegeneration = now();
        regenerate(account, sudo, vault(3, 64, 3)).andExpect(status().isNoContent());
        assertThat(recoveryDate(account, sudo))
                .isBetween(beforeRegeneration, now())
                .isAfter(created.plus(Duration.ofHours(2)));
    }

    @Test
    @DisplayName("SEC-20 : la régénération de la clé de récupération est une rotation de clé, journalisée avec la"
            + " version du coffre")
    void sec20RegenerationIsJournaled() throws Exception {
        KeysTestClient account = KeysTestClient.account(mvc, mail, "rk_journal");
        save(account, vault(1, 64, 1)).andExpect(status().isNoContent());

        regenerate(account, reauthenticated(account), vault(2, 64, 2)).andExpect(status().isNoContent());

        assertThat(jdbc.sql("SELECT details ->> 'vaultVersion' FROM security_events"
                                + " WHERE user_id = :user AND type = 'RECOVERY_KEY_REGENERATED'")
                        .param("user", account.id)
                        .query(String.class)
                        .list())
                .containsExactly("2");
    }

    @Test
    @DisplayName("QA-05, SEC-01 : régénération sans session 401, sans jeton CSRF 403, en session restreinte 403 ;"
            + " champ inconnu 400")
    void qa05RegenerationAccessIsChecked() throws Exception {
        AuthClient client = new AuthClient(mvc, mail);
        Cookie restricted =
                client.register("rk_restreint@exemple.ca", "rk_restreint").session();
        KeysTestClient account = KeysTestClient.account(mvc, mail, "rk_acces");
        save(account, vault(1, 64, 1)).andExpect(status().isNoContent());
        Map<String, Object> extra = vault(2, 16, 0);
        extra.put("userId", account.id.toString());

        mvc.perform(client.unsafe(put(RECOVERY), null, vault(2, 16, 0)))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("UNAUTHENTICATED"));
        mvc.perform(client.unsafe(put(RECOVERY), restricted, vault(1, 16, 0)))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));
        mvc.perform(client.from(put(RECOVERY)).cookie(account.session))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));
        Cookie sudo = reauthenticated(account);
        regenerate(account, sudo, extra)
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"));
        read(account, sudo).andExpect(jsonPath("$.vaultVersion").value(1));
    }
}

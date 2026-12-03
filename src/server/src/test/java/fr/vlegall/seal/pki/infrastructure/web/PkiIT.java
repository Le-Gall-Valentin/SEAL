package fr.vlegall.seal.pki.infrastructure.web;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import fr.vlegall.seal.crypto.Ed25519;
import fr.vlegall.seal.pki.domain.model.Crl;
import fr.vlegall.seal.pki.domain.port.out.AuthoritySigner;
import fr.vlegall.seal.support.AuthClient;
import fr.vlegall.seal.support.RecordingMailSender;
import fr.vlegall.seal.support.SealIntegrationTest;
import jakarta.servlet.http.Cookie;
import java.security.SecureRandom;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.Base64;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.MockMvc;
import tools.jackson.databind.JsonNode;

/** KEY-10, KEY-11, QA-05 : {@code GET /api/v1/pki/ca}, pour la seule session complète (ADR 0025, point 9). */
@SealIntegrationTest
class PkiIT {

    private static final String CA = "/api/v1/pki/ca";
    private static final String CRL = "/api/v1/pki/crl";

    @Autowired
    private MockMvc mvc;

    @Autowired
    private RecordingMailSender mail;

    @Autowired
    private AuthoritySigner authority;

    @Autowired
    private JdbcClient jdbc;

    /** Un certificat révoqué pour le compte {@code user}, motif 4 (remplacé), à {@code at}. */
    private byte[] revokedCertificate(UUID user, Instant at) {
        byte[] serial = new byte[16];
        new SecureRandom().nextBytes(serial);
        jdbc.sql("INSERT INTO identity_certificates (serial, user_id, ik_public, not_before, not_after, cert_bytes,"
                        + " signature, revoked_at, revocation_reason) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 4)")
                .param(serial)
                .param(user)
                .param(new byte[32])
                .param(Timestamp.from(at.minusSeconds(3600)))
                .param(Timestamp.from(at.plusSeconds(3600)))
                .param(new byte[1])
                .param(new byte[64])
                .param(Timestamp.from(at))
                .update();
        return serial;
    }

    @Test
    @DisplayName("KEY-13 : la session complète lit la CRL signée par l'Autorité, avec chaque révocation et son motif")
    void key13FullSessionReadsTheSignedCrl() throws Exception {
        AuthClient client = new AuthClient(mvc, mail);
        Cookie full = client.verify(client.register("pki.crl@exemple.ca", "pki_crl"));
        UUID user = jdbc.sql("SELECT id FROM users WHERE username = 'pki_crl'")
                .query(UUID.class)
                .single();
        Instant at = Instant.parse("2026-12-01T09:30:00.250789Z");
        byte[] serial = revokedCertificate(user, at);
        Base64.Encoder encoder = Base64.getUrlEncoder().withoutPadding();

        JsonNode crl = AuthClient.body(mvc.perform(get(CRL).secure(true).cookie(full))
                .andExpect(status().isOk())
                .andReturn());

        assertThat(crl.propertyNames()).containsExactlyInAnyOrder("issuedAt", "nextUpdate", "revoked", "signature");
        JsonNode entry = crl.get("revoked")
                .valueStream()
                .filter(candidate -> candidate.get("serial").asString().equals(encoder.encodeToString(serial)))
                .findFirst()
                .orElseThrow();
        assertThat(entry.propertyNames()).containsExactlyInAnyOrder("serial", "revokedAt", "reason");
        assertThat(entry.get("revokedAt").asString()).isEqualTo("2026-12-01T09:30:00.250Z");
        assertThat(entry.get("reason").intValue()).isEqualTo(4);
        List<Crl.Entry> entries = crl.get("revoked")
                .valueStream()
                .map(node -> new Crl.Entry(
                        Base64.getUrlDecoder().decode(node.get("serial").asString()),
                        Instant.parse(node.get("revokedAt").asString()),
                        node.get("reason").intValue()))
                .toList();
        byte[] encoded = new Crl(
                        Instant.parse(crl.get("issuedAt").asString()),
                        Instant.parse(crl.get("nextUpdate").asString()),
                        entries)
                .encode();
        assertThat(Ed25519.verify(
                        authority.key().publicKey(),
                        encoded,
                        Base64.getUrlDecoder().decode(crl.get("signature").asString())))
                .isTrue();
    }

    @Test
    @DisplayName("KEY-13 : la base refuse une révocation sans motif, ou un motif sans révocation")
    void key13RevocationAndReasonGoTogether() throws Exception {
        AuthClient client = new AuthClient(mvc, mail);
        client.verify(client.register("pki.motif@exemple.ca", "pki_motif"));
        UUID user = jdbc.sql("SELECT id FROM users WHERE username = 'pki_motif'")
                .query(UUID.class)
                .single();
        byte[] serial = revokedCertificate(user, Instant.parse("2026-12-01T09:30:00Z"));

        assertThatThrownBy(() -> jdbc.sql("UPDATE identity_certificates SET revocation_reason = NULL WHERE serial = ?")
                        .param(serial)
                        .update())
                .isInstanceOf(DataIntegrityViolationException.class);
        assertThatThrownBy(() -> jdbc.sql("UPDATE identity_certificates SET revoked_at = NULL WHERE serial = ?")
                        .param(serial)
                        .update())
                .isInstanceOf(DataIntegrityViolationException.class);
    }

    @Test
    @DisplayName("KEY-13, QA-05 : sans session, la CRL répond 401 ; une session restreinte, 403")
    void key13CrlNeedsAFullSession() throws Exception {
        mvc.perform(get(CRL).secure(true))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("UNAUTHENTICATED"));
        AuthClient client = new AuthClient(mvc, mail);
        Cookie restricted =
                client.register("pki.crl.restreint@exemple.ca", "pki_crl_r").session();
        mvc.perform(get(CRL).secure(true).cookie(restricted))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));
    }

    @AfterEach
    void resetMail() {
        mail.reset();
    }

    @Test
    @DisplayName("KEY-11 : la session complète lit la clé publique, l'identifiant et l'empreinte de l'Autorité")
    void key11FullSessionReadsTheAuthority() throws Exception {
        AuthClient client = new AuthClient(mvc, mail);
        Cookie full = client.verify(client.register("pki.ca@exemple.ca", "pki_ca"));
        Base64.Encoder encoder = Base64.getUrlEncoder().withoutPadding();

        mvc.perform(get(CA).secure(true).cookie(full))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.publicKey")
                        .value(encoder.encodeToString(authority.key().publicKey())))
                .andExpect(jsonPath("$.keyId")
                        .value(encoder.encodeToString(authority.key().keyId())))
                .andExpect(jsonPath("$.fingerprint").value(authority.key().fingerprint()))
                .andExpect(jsonPath("$.fingerprint").value(org.hamcrest.Matchers.matchesPattern("[0-9A-F]{64}")));
    }

    @Test
    @DisplayName("QA-05 : sans session, 401 UNAUTHENTICATED")
    void qa05AnonymousIsUnauthenticated() throws Exception {
        mvc.perform(get(CA).secure(true))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("UNAUTHENTICATED"));
    }

    @Test
    @DisplayName("AUTH-16, QA-05 : une session restreinte reçoit 403 FORBIDDEN")
    void qa05RestrictedSessionIsForbidden() throws Exception {
        AuthClient client = new AuthClient(mvc, mail);
        Cookie restricted =
                client.register("pki.restreint@exemple.ca", "pki_restreint").session();

        mvc.perform(get(CA).secure(true).cookie(restricted))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));
    }
}

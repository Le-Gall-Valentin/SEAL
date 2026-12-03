package fr.vlegall.seal.pki.application.handler;

import static org.assertj.core.api.Assertions.assertThat;

import fr.vlegall.seal.crypto.Ed25519;
import fr.vlegall.seal.pki.application.port.in.SignedRevocationList;
import fr.vlegall.seal.pki.domain.model.Crl;
import fr.vlegall.seal.pki.domain.model.RevocationReason;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.time.temporal.ChronoUnit;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/** KEY-13 : liste de révocation signée par l'Autorité (CDC 6.2, ADR 0049). */
@DisplayName("KEY-13 : liste de révocation")
class RevocationListHandlerTest {

    private static final Instant NOW = Instant.parse("2026-12-02T10:00:00.123456Z");
    private static final byte[] HIGH = {(byte) 0x90, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1};
    private static final byte[] LOW = {0x10, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 2};

    private final TestAuthority ca = new TestAuthority();
    private final InMemoryCertificates certificates = new InMemoryCertificates();
    private final RevocationListHandler handler =
            new RevocationListHandler(ca, certificates, Clock.fixed(NOW, ZoneOffset.UTC));

    @Test
    @DisplayName("KEY-13 : la CRL liste chaque certificat révoqué avec sa date et son motif, triée par numéro")
    void key13ListsEachRevokedCertificate() {
        certificates.revoke(HIGH, NOW.minusSeconds(60), RevocationReason.SUPERSEDED);
        certificates.revoke(LOW, NOW.minusSeconds(30), RevocationReason.SUPERSEDED);

        Crl crl = handler.current().crl();

        assertThat(crl.revoked())
                .extracting(Crl.Entry::serial)
                .containsExactly(LOW, HIGH); // 0x10 avant 0x90 : ordre des octets, non signé
        assertThat(crl.revoked().getLast().revokedAt())
                .isEqualTo(NOW.minusSeconds(60).truncatedTo(ChronoUnit.MILLIS)); // date signée en millisecondes
        assertThat(crl.revoked()).allSatisfy(entry -> assertThat(entry.reason()).isEqualTo(4));
    }

    @Test
    @DisplayName("KEY-13 : nextUpdate vaut issuedAt plus une heure, à la milliseconde")
    void key13NextUpdateIsOneHourLater() {
        Crl crl = handler.current().crl();

        assertThat(crl.issuedAt()).isEqualTo(Instant.parse("2026-12-02T10:00:00.123Z"));
        assertThat(Duration.between(crl.issuedAt(), crl.nextUpdate())).isEqualTo(Duration.ofHours(1));
    }

    @Test
    @DisplayName("KEY-13 : la CRL, vide ou non, est signée par l'Autorité")
    void key13CrlIsSignedByTheAuthority() {
        SignedRevocationList empty = handler.current();
        certificates.revoke(LOW, NOW, RevocationReason.SUPERSEDED);
        SignedRevocationList one = handler.current();

        assertThat(empty.crl().revoked()).isEmpty();
        assertThat(Ed25519.verify(ca.publicKey(), empty.crl().encode(), empty.signature()))
                .isTrue();
        assertThat(Ed25519.verify(ca.publicKey(), one.crl().encode(), one.signature()))
                .isTrue();
    }
}

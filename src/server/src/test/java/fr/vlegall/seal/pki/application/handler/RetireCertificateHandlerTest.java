package fr.vlegall.seal.pki.application.handler;

import static org.assertj.core.api.Assertions.assertThat;

import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.pki.domain.model.RevocationReason;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.Arrays;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/** ACC-07, KEY-13, ADR 0055 : à la suppression du compte, son certificat est révoqué pour cessation d'activité. */
class RetireCertificateHandlerTest {

    private static final UserId SUBJECT = new UserId(UUID.fromString("0192f7a1-ffff-7000-8000-00000000a11c"));
    private static final Instant NOW = Instant.parse("2026-12-10T12:00:00Z");

    private final TestAuthority ca = new TestAuthority();
    private final InMemoryCertificates certificates = new InMemoryCertificates();
    private final Instant later = NOW.plus(Duration.ofDays(2));
    private final RetireCertificateHandler handler =
            new RetireCertificateHandler(certificates, Clock.fixed(later, ZoneOffset.UTC));

    private byte[] issue(UserId subject, byte seed) {
        return new IssueCertificateHandler(
                        ca,
                        certificates,
                        new InMemoryTransparencyLog(),
                        count -> {
                            byte[] serial = new byte[count];
                            Arrays.fill(serial, seed);
                            return serial;
                        },
                        Clock.fixed(NOW, ZoneOffset.UTC))
                .issue(subject, "valentin.dupont", new byte[32])
                .orElseThrow()
                .serial();
    }

    @Test
    @DisplayName("KEY-13 : sans certificat non révoqué, rien n'est révoqué")
    void key13WithoutCertificateNothingIsRevoked() {
        handler.retire(SUBJECT);

        assertThat(certificates.revoked).isEmpty();
    }

    @Test
    @DisplayName("ACC-07, KEY-13 : le certificat du compte, et lui seul, est révoqué au motif cessationOfOperation")
    void acc07RevokesTheCertificateOfTheAccountOnly() {
        byte[] serial = issue(SUBJECT, (byte) 1);
        UserId other = new UserId(UUID.randomUUID());
        issue(other, (byte) 2);

        handler.retire(SUBJECT);

        assertThat(certificates.revoked)
                .containsExactly(
                        new InMemoryCertificates.Revocation(serial, later, RevocationReason.CESSATION_OF_OPERATION));
        assertThat(certificates.findUnrevoked(other)).isPresent();
    }
}

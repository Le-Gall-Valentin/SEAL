package fr.vlegall.seal.pki.domain.model;

import static fr.vlegall.seal.support.ProtocolVectors.bytes;
import static fr.vlegall.seal.support.ProtocolVectors.instant;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import fr.vlegall.seal.crypto.Ed25519;
import fr.vlegall.seal.support.ProtocolVectors;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.stream.Stream;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.DynamicTest;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestFactory;
import tools.jackson.databind.JsonNode;

/** KEY-13 : liste de révocation signée (CDC 6.2, PROTOCOL.md section 9, ADR 0049). */
@DisplayName("KEY-13 : liste de révocation")
class CrlTest {

    private static final ProtocolVectors VECTORS = ProtocolVectors.nonRepudiation();

    static Crl crl(JsonNode fields) {
        List<Crl.Entry> revoked = fields.get("revoked")
                .valueStream()
                .map(entry -> new Crl.Entry(
                        bytes(entry, "serial"),
                        instant(entry, "revokedAt"),
                        entry.get("reason").intValue()))
                .toList();
        return new Crl(instant(fields, "issuedAt"), instant(fields, "nextUpdate"), revoked);
    }

    @TestFactory
    @DisplayName("KEY-13 : une CRL des vecteurs est encodée à l'octet près, entrées triées, et signée par la CA")
    Stream<DynamicTest> key13CrlsMatchTheVectors() {
        byte[] authority = VECTORS.publicKey("ca");
        return VECTORS.cases("crls")
                .map(vector -> DynamicTest.dynamicTest(vector.get("name").asString(), () -> {
                    byte[] encoded = crl(vector.get("fields")).encode();
                    assertThat(encoded).isEqualTo(bytes(vector, "encoded"));
                    assertThat(Ed25519.verify(authority, encoded, bytes(vector, "signature")))
                            .isTrue();
                }));
    }

    @TestFactory
    @DisplayName("QA-04 : une falsification de CRL est refusée")
    Stream<DynamicTest> qa04CrlForgeriesAreRejected() {
        return VECTORS.forgeries("crl")
                .map(forgery -> DynamicTest.dynamicTest(
                        forgery.get("name").asString(),
                        () -> assertThat(Ed25519.verify(
                                        VECTORS.publicKey(
                                                forgery.get("verifier").asString()),
                                        crl(forgery.get("fields")).encode(),
                                        bytes(forgery, "signature")))
                                .isFalse()));
    }

    @Test
    @DisplayName("KEY-13 : une CRL émise vaut une heure, à la milliseconde")
    void key13IssuedCrlIsValidForOneHour() {
        Instant now = Instant.parse("2026-12-02T10:00:00.123456Z");

        Crl crl = Crl.issue(now, List.of());

        assertThat(crl.issuedAt()).isEqualTo(Instant.parse("2026-12-02T10:00:00.123Z"));
        assertThat(Duration.between(crl.issuedAt(), crl.nextUpdate())).isEqualTo(Duration.ofHours(1));
    }

    @Test
    @DisplayName("KEY-13 : une entrée refuse un numéro de série qui n'a pas 16 octets ou un motif hors d'un octet")
    void key13EntryRejectsMalformedFields() {
        Instant at = Instant.parse("2026-12-02T10:00:00Z");
        assertThatThrownBy(() -> new Crl.Entry(new byte[15], at, 4)).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> new Crl.Entry(new byte[16], at, 256)).isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    @DisplayName(
            "KEY-13 : la date de révocation d'une entrée est signée en millisecondes ; plus fine, elle est refusée")
    void key13EntryDateIsInMilliseconds() {
        Instant finer = Instant.parse("2026-12-02T10:00:00.000001Z");

        assertThatThrownBy(() -> new Crl.Entry(new byte[16], finer, 4)).isInstanceOf(IllegalArgumentException.class);
    }
}

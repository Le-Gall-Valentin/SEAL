package fr.vlegall.seal.pki.domain.model;

import fr.vlegall.seal.crypto.Canonical;
import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Arrays;
import java.util.Comparator;
import java.util.HexFormat;
import java.util.List;
import java.util.Objects;

/**
 * KEY-13 : liste de révocation signée par l'Autorité (CDC 6.2, PROTOCOL.md section 9, ADR 0049). Les entrées sont
 * triées par octets du numéro de série : l'ordre de la liste fournie ne change pas les octets signés.
 *
 * <pre>
 * Crl = struct("SEAL-crl-v1", u64(issuedAt), u64(nextUpdate), list(revoked))
 * revoked = bytes(serial) || u64(revokedAt) || u8(reason)
 * </pre>
 */
public record Crl(Instant issuedAt, Instant nextUpdate, List<Entry> revoked) {

    public static final String LABEL = "SEAL-crl-v1";

    /** KEY-13 : une CRL vaut une heure. */
    public static final Duration VALIDITY = Duration.ofHours(1);

    private static final Comparator<Entry> BY_SERIAL =
            (left, right) -> Arrays.compareUnsigned(left.serial, right.serial);

    public Crl {
        Objects.requireNonNull(issuedAt, "issuedAt");
        Objects.requireNonNull(nextUpdate, "nextUpdate");
        if (!nextUpdate.isAfter(issuedAt)) {
            throw new IllegalArgumentException("nextUpdate suit issuedAt");
        }
        revoked = Objects.requireNonNull(revoked, "revoked").stream()
                .sorted(BY_SERIAL)
                .toList();
    }

    /** KEY-13 : CRL émise à {@code now}, ramené à la milliseconde, valable une heure. */
    public static Crl issue(Instant now, List<Entry> revoked) {
        Instant issuedAt = now.truncatedTo(ChronoUnit.MILLIS);
        return new Crl(issuedAt, issuedAt.plus(VALIDITY), revoked);
    }

    /** Entrées triées par numéro de série ; copie rendue, SpotBugs ne sachant pas {@code toList()} non modifiable. */
    @Override
    public List<Entry> revoked() {
        return List.copyOf(revoked);
    }

    /** Octets signés par l'Autorité. */
    public byte[] encode() {
        return Canonical.struct(
                LABEL,
                Canonical.u64(issuedAt.toEpochMilli()),
                Canonical.u64(nextUpdate.toEpochMilli()),
                Canonical.list(
                        entry -> Canonical.concat(
                                Canonical.bytes(entry.serial),
                                Canonical.u64(entry.revokedAt.toEpochMilli()),
                                Canonical.u8(entry.reason)),
                        revoked));
    }

    /** Un certificat révoqué : son numéro de série, la date et le motif de X.509 (RFC 5280, CRLReason). */
    public record Entry(byte[] serial, Instant revokedAt, int reason) {

        public Entry {
            if (Objects.requireNonNull(serial, "serial").length != SealCertificate.SERIAL_BYTES) {
                throw new IllegalArgumentException("un numéro de série fait 16 octets");
            }
            serial = serial.clone();
            if (!Objects.requireNonNull(revokedAt, "revokedAt").equals(revokedAt.truncatedTo(ChronoUnit.MILLIS))) {
                throw new IllegalArgumentException("la date signée est en millisecondes");
            }
            if (reason < 0 || reason > 0xFF) {
                throw new IllegalArgumentException("motif hors d'un octet");
            }
        }

        @Override
        public byte[] serial() {
            return serial.clone();
        }

        @Override
        public boolean equals(Object other) {
            return other instanceof Entry that
                    && Arrays.equals(serial, that.serial)
                    && revokedAt.equals(that.revokedAt)
                    && reason == that.reason;
        }

        @Override
        public int hashCode() {
            return Objects.hash(Arrays.hashCode(serial), revokedAt, reason);
        }

        @Override
        public String toString() {
            return "Entry[serial=" + HexFormat.of().formatHex(serial) + ", reason=" + reason + "]";
        }
    }
}

package fr.vlegall.seal.keys.domain.model;

import java.time.Instant;
import java.util.Objects;
import java.util.Optional;

/** 14.3, ADR 0043 (point 10) : un certificat d'identité, révoqué ou non, et sa date de révocation s'il en a une. */
public record RecordedIdentity(IdentityCertificate certificate, Optional<Instant> revokedAt) {

    public RecordedIdentity {
        Objects.requireNonNull(certificate, "certificate");
        Objects.requireNonNull(revokedAt, "revokedAt");
    }

    /** Valable à {@code at} : non révoqué, et {@code notBefore} inclus à {@code notAfter} exclu. */
    public boolean currentAt(Instant at) {
        return revokedAt.isEmpty() && !at.isBefore(certificate.notBefore()) && at.isBefore(certificate.notAfter());
    }
}

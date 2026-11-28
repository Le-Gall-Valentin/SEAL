package fr.vlegall.seal.pki.domain.model;

import java.time.Instant;
import java.util.Objects;
import java.util.Optional;

/** 14.3, ADR 0043 (point 10) : un certificat émis, tel que la base le garde, et sa date de révocation s'il en a une. */
public record RecordedCertificate(IssuedCertificate issued, Optional<Instant> revokedAt) {

    public RecordedCertificate {
        Objects.requireNonNull(issued, "issued");
        Objects.requireNonNull(revokedAt, "revokedAt");
    }
}

package fr.vlegall.seal.pki.application.port.in;

import java.time.Instant;
import java.util.Optional;

/** 14.3, ADR 0043 (point 10) : un certificat, révoqué ou non, et sa date de révocation s'il en a une. */
public interface RecordedCertificateDetails extends CertificateDetails {

    Optional<Instant> revokedAt();
}

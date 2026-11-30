package fr.vlegall.seal.pki.application.port.in;

import java.util.Optional;

/**
 * 14.3, MSG-24, ADR 0043 (point 10) : un certificat par son numéro de série, révocation comprise, demandé par le
 * contexte {@code keys}. Aucun contrôle d'accès ici : {@code keys} décide qui peut le lire (ADR 0046, point 5).
 */
public interface CertificateBySerialQuery {

    Optional<RecordedCertificateDetails> bySerial(byte[] serial);
}

package fr.vlegall.seal.keys.application.port.in;

import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.keys.domain.model.RecordedIdentity;
import java.util.Optional;

/**
 * 14.3, ADR 0043 (point 10), ADR 0046 (point 5) : un certificat par son numéro de série, révocation comprise, si
 * {@code caller} peut le lire ; vide sinon, comme un numéro inconnu (A01).
 */
public interface CertificateQuery {

    Optional<RecordedIdentity> bySerial(UserId caller, byte[] serial);
}

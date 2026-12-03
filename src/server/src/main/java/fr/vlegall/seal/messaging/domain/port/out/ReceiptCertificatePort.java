package fr.vlegall.seal.messaging.domain.port.out;

import fr.vlegall.seal.common.UserId;
import java.time.Instant;
import java.util.Optional;

/** NR-05 : le certificat qui doit vérifier un accusé, demandé au contexte {@code keys} (ADR 0049). */
public interface ReceiptCertificatePort {

    /** L'IK du certificat {@code serial}, s'il appartient à {@code owner}, n'est pas révoqué et vaut à {@code at}. */
    Optional<byte[]> identityKey(UserId owner, byte[] serial, Instant at);

    /** Vrai si le certificat {@code serial} de {@code owner} est révoqué. */
    boolean revoked(UserId owner, byte[] serial);
}

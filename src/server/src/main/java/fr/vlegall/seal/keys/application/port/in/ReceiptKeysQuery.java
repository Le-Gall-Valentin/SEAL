package fr.vlegall.seal.keys.application.port.in;

import fr.vlegall.seal.common.UserId;
import java.time.Instant;
import java.util.Optional;

/**
 * NR-05, ADR 0049 : le certificat qui vérifie un accusé, demandé par le contexte {@code messaging}. Relu en base à chaque
 * appel (médiation complète, ADR 0025).
 */
public interface ReceiptKeysQuery {

    /** L'IK du certificat {@code serial} de {@code owner}, s'il est non révoqué et valable à {@code at}. */
    Optional<byte[]> identityKey(UserId owner, byte[] serial, Instant at);

    /** {@code serial} est un certificat de {@code owner}, révoqué. */
    boolean revokedCertificate(UserId owner, byte[] serial);
}

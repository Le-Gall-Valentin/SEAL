package fr.vlegall.seal.conversations.domain.port.out;

import fr.vlegall.seal.common.UserId;
import java.time.Instant;
import java.util.Optional;

/** GRP-10, ADR 0051 : le certificat qui doit vérifier une opération de groupe, demandé au contexte {@code keys}. */
public interface ActorCertificatePort {

    /** L'IK du certificat {@code serial}, s'il appartient à {@code owner}, n'est pas révoqué et vaut à {@code at}. */
    Optional<byte[]> identityKey(UserId owner, byte[] serial, Instant at);

    /** {@code serial} est un certificat de {@code owner}, révoqué. */
    boolean revoked(UserId owner, byte[] serial);
}

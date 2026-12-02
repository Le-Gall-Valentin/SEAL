package fr.vlegall.seal.keys.application.port.in;

import fr.vlegall.seal.common.UserId;
import java.time.Instant;
import java.util.Optional;

/**
 * MSG-24, ADR 0046 : les contrôles de clés d'une enveloppe, et ceux d'un accusé (NR-05, ADR 0049), demandés par le
 * contexte {@code messaging}. Relus en base à
 * chaque appel (médiation complète, ADR 0025).
 */
public interface SenderKeysQuery {

    /** {@code serial} est le certificat de {@code sender}, non révoqué et valable à {@code at}. */
    boolean currentCertificate(UserId sender, byte[] serial, Instant at);

    /** {@code serial} est un certificat de {@code sender}, révoqué (KEY-34). */
    boolean revokedCertificate(UserId sender, byte[] serial);

    /** {@code ekId} est une sous-clé de {@code recipient}, liée à son certificat courant et vivante à {@code at}. */
    boolean liveSubkey(UserId recipient, byte[] ekId, Instant at);

    /** NR-05 : l'IK du certificat {@code serial} de {@code owner}, s'il est non révoqué et valable à {@code at}. */
    Optional<byte[]> identityKey(UserId owner, byte[] serial, Instant at);
}

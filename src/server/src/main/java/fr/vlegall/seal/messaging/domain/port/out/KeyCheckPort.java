package fr.vlegall.seal.messaging.domain.port.out;

import fr.vlegall.seal.common.UserId;
import java.time.Instant;

/** MSG-24 : les clés d'une enveloppe, demandées au contexte {@code keys} (ADR 0043, point 2). */
public interface KeyCheckPort {

    boolean currentCertificate(UserId sender, byte[] serial, Instant at);

    boolean revokedCertificate(UserId sender, byte[] serial);

    boolean liveSubkey(UserId recipient, byte[] ekId, Instant at);
}

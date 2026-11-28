package fr.vlegall.seal.messaging.infrastructure.keys;

import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.keys.application.port.in.SenderKeysQuery;
import fr.vlegall.seal.messaging.domain.port.out.KeyCheckPort;
import java.time.Instant;
import org.springframework.stereotype.Component;

/** MSG-24 : demande les clés d'une enveloppe au contexte {@code keys}, par son port d'entrée (ADR 0008, règle 7). */
@Component
public class KeyCheckAdapter implements KeyCheckPort {

    private final SenderKeysQuery keys;

    public KeyCheckAdapter(SenderKeysQuery keys) {
        this.keys = keys;
    }

    @Override
    public boolean currentCertificate(UserId sender, byte[] serial, Instant at) {
        return keys.currentCertificate(sender, serial, at);
    }

    @Override
    public boolean revokedCertificate(UserId sender, byte[] serial) {
        return keys.revokedCertificate(sender, serial);
    }

    @Override
    public boolean liveSubkey(UserId recipient, byte[] ekId, Instant at) {
        return keys.liveSubkey(recipient, ekId, at);
    }
}

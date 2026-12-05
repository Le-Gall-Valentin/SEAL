package fr.vlegall.seal.conversations.infrastructure.keys;

import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.conversations.domain.port.out.ActorCertificatePort;
import fr.vlegall.seal.keys.application.port.in.SignerKeysQuery;
import java.time.Instant;
import java.util.Optional;
import org.springframework.stereotype.Component;

/** GRP-10 : le certificat de l'acteur d'une opération, demandé au contexte {@code keys} par son port d'entrée. */
@Component
public class ActorCertificateAdapter implements ActorCertificatePort {

    private final SignerKeysQuery keys;

    public ActorCertificateAdapter(SignerKeysQuery keys) {
        this.keys = keys;
    }

    @Override
    public Optional<byte[]> identityKey(UserId owner, byte[] serial, Instant at) {
        return keys.identityKey(owner, serial, at);
    }

    @Override
    public boolean revoked(UserId owner, byte[] serial) {
        return keys.revokedCertificate(owner, serial);
    }
}

package fr.vlegall.seal.messaging.infrastructure.keys;

import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.keys.application.port.in.ReceiptKeysQuery;
import fr.vlegall.seal.messaging.domain.port.out.ReceiptCertificatePort;
import java.time.Instant;
import java.util.Optional;
import org.springframework.stereotype.Component;

/** NR-05 : le certificat d'un accusé, demandé au contexte {@code keys} par son port d'entrée (ADR 0008, règle 7). */
@Component
public class ReceiptCertificateAdapter implements ReceiptCertificatePort {

    private final ReceiptKeysQuery keys;

    public ReceiptCertificateAdapter(ReceiptKeysQuery keys) {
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

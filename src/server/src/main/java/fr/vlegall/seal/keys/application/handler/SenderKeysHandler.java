package fr.vlegall.seal.keys.application.handler;

import fr.vlegall.seal.common.ApplicationService;
import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.keys.application.port.in.ReceiptKeysQuery;
import fr.vlegall.seal.keys.application.port.in.SenderKeysQuery;
import fr.vlegall.seal.keys.domain.model.IdentityCertificate;
import fr.vlegall.seal.keys.domain.model.RecordedIdentity;
import fr.vlegall.seal.keys.domain.port.out.CertificationPort;
import fr.vlegall.seal.keys.domain.port.out.SubkeyRepository;
import java.time.Instant;
import java.util.Arrays;
import java.util.Optional;
import org.springframework.transaction.annotation.Transactional;

@ApplicationService
public class SenderKeysHandler implements SenderKeysQuery, ReceiptKeysQuery {

    private final CertificationPort certification;
    private final SubkeyRepository subkeys;

    public SenderKeysHandler(CertificationPort certification, SubkeyRepository subkeys) {
        this.certification = certification;
        this.subkeys = subkeys;
    }

    @Override
    @Transactional(readOnly = true)
    public boolean currentCertificate(UserId sender, byte[] serial, Instant at) {
        return owned(sender, serial).filter(recorded -> recorded.currentAt(at)).isPresent();
    }

    @Override
    @Transactional(readOnly = true)
    public boolean revokedCertificate(UserId owner, byte[] serial) {
        return owned(owner, serial)
                .filter(recorded -> recorded.revokedAt().isPresent())
                .isPresent();
    }

    @Override
    @Transactional(readOnly = true)
    public Optional<byte[]> identityKey(UserId owner, byte[] serial, Instant at) {
        return owned(owner, serial)
                .filter(recorded -> recorded.currentAt(at))
                .map(recorded -> recorded.certificate().ikPublic());
    }

    /** Une sous-clé d'un certificat révoqué ou d'un autre compte ne compte pas (KEY-34, ADR 0025, point 15). */
    @Override
    @Transactional(readOnly = true)
    public boolean liveSubkey(UserId recipient, byte[] ekId, Instant at) {
        Optional<IdentityCertificate> current = certification.current(recipient);
        return current.isPresent()
                && subkeys.findLive(recipient, current.get().serial(), at).stream()
                        .anyMatch(subkey -> Arrays.equals(subkey.binding().ekId(), ekId));
    }

    private Optional<RecordedIdentity> owned(UserId sender, byte[] serial) {
        return certification
                .bySerial(serial)
                .filter(recorded -> recorded.certificate().subject().equals(sender));
    }
}

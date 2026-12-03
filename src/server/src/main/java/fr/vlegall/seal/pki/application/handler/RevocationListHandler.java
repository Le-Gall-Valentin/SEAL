package fr.vlegall.seal.pki.application.handler;

import fr.vlegall.seal.common.ApplicationService;
import fr.vlegall.seal.pki.application.port.in.RevocationListQuery;
import fr.vlegall.seal.pki.application.port.in.SignedRevocationList;
import fr.vlegall.seal.pki.domain.model.Crl;
import fr.vlegall.seal.pki.domain.port.out.AuthoritySigner;
import fr.vlegall.seal.pki.domain.port.out.CertificateRepository;
import java.time.Clock;
import org.springframework.transaction.annotation.Transactional;

@ApplicationService
public class RevocationListHandler implements RevocationListQuery {

    private final AuthoritySigner signer;
    private final CertificateRepository certificates;
    private final Clock clock;

    public RevocationListHandler(AuthoritySigner signer, CertificateRepository certificates, Clock clock) {
        this.signer = signer;
        this.certificates = certificates;
        this.clock = clock;
    }

    /** KEY-13 : chaque certificat révoqué, émis maintenant et signé ; une liste vide reste signée. */
    @Override
    @Transactional(readOnly = true)
    public SignedRevocationList current() {
        Crl crl = Crl.issue(clock.instant(), certificates.revoked());
        return new Signed(crl, signer.sign(crl.encode()));
    }

    private record Signed(Crl crl, byte[] signature) implements SignedRevocationList {

        @Override
        public byte[] signature() {
            return signature.clone();
        }
    }
}

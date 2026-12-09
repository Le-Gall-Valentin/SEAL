package fr.vlegall.seal.pki.application.handler;

import fr.vlegall.seal.common.ApplicationService;
import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.pki.application.port.in.RetireCertificateUseCase;
import fr.vlegall.seal.pki.domain.model.RevocationReason;
import fr.vlegall.seal.pki.domain.port.out.CertificateRepository;
import java.time.Clock;
import org.springframework.transaction.annotation.Transactional;

@ApplicationService
public class RetireCertificateHandler implements RetireCertificateUseCase {

    private final CertificateRepository certificates;
    private final Clock clock;

    public RetireCertificateHandler(CertificateRepository certificates, Clock clock) {
        this.certificates = certificates;
        this.clock = clock;
    }

    /** KEY-13 : la CRL liste ensuite le certificat, avec ce motif. Sans certificat non révoqué, rien n'est fait. */
    @Override
    @Transactional
    public void retire(UserId subject) {
        certificates
                .findUnrevoked(subject)
                .ifPresent(record ->
                        certificates.revoke(record.serial(), clock.instant(), RevocationReason.CESSATION_OF_OPERATION));
    }
}

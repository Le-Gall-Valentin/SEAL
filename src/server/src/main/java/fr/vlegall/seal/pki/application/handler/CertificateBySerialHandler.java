package fr.vlegall.seal.pki.application.handler;

import fr.vlegall.seal.common.ApplicationService;
import fr.vlegall.seal.pki.application.port.in.CertificateBySerialQuery;
import fr.vlegall.seal.pki.application.port.in.RecordedCertificateDetails;
import fr.vlegall.seal.pki.domain.port.out.CertificateRepository;
import java.util.Optional;
import org.springframework.transaction.annotation.Transactional;

@ApplicationService
public class CertificateBySerialHandler implements CertificateBySerialQuery {

    private final CertificateRepository certificates;

    public CertificateBySerialHandler(CertificateRepository certificates) {
        this.certificates = certificates;
    }

    /** Relu en base à chaque appel (médiation complète, ADR 0025) : une révocation se voit aussitôt. */
    @Override
    @Transactional(readOnly = true)
    public Optional<RecordedCertificateDetails> bySerial(byte[] serial) {
        return certificates
                .findBySerial(serial)
                .map(recorded ->
                        new RecordedDetailsView(new CertificateDetailsView(recorded.issued()), recorded.revokedAt()));
    }
}

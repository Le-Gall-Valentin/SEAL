package fr.vlegall.seal.keys.infrastructure.pki;

import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.keys.domain.model.IdentityCertificate;
import fr.vlegall.seal.keys.domain.model.RecordedIdentity;
import fr.vlegall.seal.keys.domain.port.out.CertificateReplacementPort;
import fr.vlegall.seal.keys.domain.port.out.CertificationPort;
import fr.vlegall.seal.pki.application.port.in.CertificateBySerialQuery;
import fr.vlegall.seal.pki.application.port.in.CertificateDetails;
import fr.vlegall.seal.pki.application.port.in.CurrentCertificateQuery;
import fr.vlegall.seal.pki.application.port.in.IssueCertificateUseCase;
import fr.vlegall.seal.pki.application.port.in.ReplaceCertificateUseCase;
import fr.vlegall.seal.pki.application.port.in.RetireCertificateUseCase;
import java.util.Optional;
import org.springframework.stereotype.Component;

/** Fait certifier une clé par le contexte {@code pki}, par ses ports d'entrée (ADR 0008, règle 7 ; ADR 0025, point 13). */
@Component
public class CertificationAdapter implements CertificationPort, CertificateReplacementPort {

    private final IssueCertificateUseCase issuance;
    private final ReplaceCertificateUseCase replacement;
    private final CurrentCertificateQuery currentCertificates;
    private final CertificateBySerialQuery certificatesBySerial;
    private final RetireCertificateUseCase retirement;

    public CertificationAdapter(
            IssueCertificateUseCase issuance,
            ReplaceCertificateUseCase replacement,
            CurrentCertificateQuery currentCertificates,
            CertificateBySerialQuery certificatesBySerial,
            RetireCertificateUseCase retirement) {
        this.issuance = issuance;
        this.replacement = replacement;
        this.currentCertificates = currentCertificates;
        this.certificatesBySerial = certificatesBySerial;
        this.retirement = retirement;
    }

    @Override
    public Optional<RecordedIdentity> bySerial(byte[] serial) {
        return certificatesBySerial
                .bySerial(serial)
                .map(recorded -> new RecordedIdentity(toCertificate(recorded), recorded.revokedAt()));
    }

    @Override
    public Optional<IdentityCertificate> certify(UserId subject, String username, byte[] ikPublic) {
        return issuance.issue(subject, username, ikPublic).map(CertificationAdapter::toCertificate);
    }

    @Override
    public Optional<IdentityCertificate> supersede(UserId subject, String username, byte[] ikPublic) {
        return replacement.supersede(subject, username, ikPublic).map(CertificationAdapter::toCertificate);
    }

    @Override
    public Optional<IdentityCertificate> current(UserId subject) {
        return currentCertificates.current(subject).map(CertificationAdapter::toCertificate);
    }

    private static IdentityCertificate toCertificate(CertificateDetails details) {
        return new IdentityCertificate(
                details.serial(),
                details.issuerKeyId(),
                details.subject(),
                details.username(),
                details.ikPublic(),
                details.notBefore(),
                details.notAfter(),
                details.usage(),
                details.signature());
    }

    @Override
    public void retire(UserId subject) {
        retirement.retire(subject);
    }
}

package fr.vlegall.seal.pki.application.handler;

import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.pki.application.port.in.RecordedCertificateDetails;
import java.time.Instant;
import java.util.Optional;

/** Un certificat relu par son numéro de série, vu des autres contextes (ADR 0008) : ses champs et sa révocation. */
record RecordedDetailsView(CertificateDetailsView details, Optional<Instant> revokedAt)
        implements RecordedCertificateDetails {

    @Override
    public byte[] serial() {
        return details.serial();
    }

    @Override
    public byte[] issuerKeyId() {
        return details.issuerKeyId();
    }

    @Override
    public UserId subject() {
        return details.subject();
    }

    @Override
    public String username() {
        return details.username();
    }

    @Override
    public byte[] ikPublic() {
        return details.ikPublic();
    }

    @Override
    public Instant notBefore() {
        return details.notBefore();
    }

    @Override
    public Instant notAfter() {
        return details.notAfter();
    }

    @Override
    public int usage() {
        return details.usage();
    }

    @Override
    public byte[] signature() {
        return details.signature();
    }
}

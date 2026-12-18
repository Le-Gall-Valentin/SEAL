package fr.vlegall.seal.keys.application.handler;

import fr.vlegall.seal.common.ApplicationService;
import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.keys.application.port.in.CertificateQuery;
import fr.vlegall.seal.keys.domain.model.RecordedIdentity;
import fr.vlegall.seal.keys.domain.port.out.CertificationPort;
import fr.vlegall.seal.keys.domain.port.out.CorrespondentPort;
import java.util.Optional;
import org.springframework.transaction.annotation.Transactional;

@ApplicationService
public class ReadCertificateHandler implements CertificateQuery {

    private final CertificationPort certification;
    private final CorrespondentPort correspondents;

    public ReadCertificateHandler(CertificationPort certification, CorrespondentPort correspondents) {
        this.certification = certification;
        this.correspondents = correspondents;
    }

    /**
     * ADR 0046 (point 5) : son propre certificat, celui d'un correspondant (émis avant le départ d'un ancien membre, ADR
     * 0061 décision 15), ou celui qui signe une opération d'un journal de groupe lisible (ADR 0052, ADR 0053) ; sinon vide
     * (A01).
     */
    @Override
    @Transactional(readOnly = true)
    public Optional<RecordedIdentity> bySerial(UserId caller, byte[] serial) {
        return certification.bySerial(serial).filter(recorded -> {
            UserId owner = recorded.certificate().subject();
            return owner.equals(caller)
                    || correspondents.correspondents(
                            caller, owner, recorded.certificate().notBefore())
                    || correspondents.signsReadableGroupOp(caller, owner, serial);
        });
    }
}

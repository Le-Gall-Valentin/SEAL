package fr.vlegall.seal.mfa.application.port.in;

import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.mfa.domain.model.TotpActivation;
import java.util.UUID;

/** AUTH-44 : active le secret en attente par un code valide. */
public interface EnableTotpUseCase {

    /**
     * Active le secret en attente si la session de lignée {@code lineage} l'a demandé il y a moins de 10 minutes (ADR
     * 0055, décision 14) et que le code est valide.
     */
    TotpActivation enable(UserId user, UUID lineage, String code);
}

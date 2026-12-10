package fr.vlegall.seal.mfa.application.port.in;

import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.mfa.domain.model.TotpSetup;
import java.util.UUID;

/** AUTH-40, AUTH-55 : nouveau secret en attente et son URI, en mode sudo. */
public interface SetupTotpUseCase {

    /** {@code lineage} : lignée de la session qui pourra seule activer ce secret (ADR 0055, décision 14). */
    TotpSetup begin(UserId user, UUID lineage);
}

package fr.vlegall.seal.authentication.application.port.in;

import fr.vlegall.seal.common.UserId;
import java.util.Set;
import java.util.UUID;

/** AUTH-54, ADR 0055 (décision 8) : lignées de session révoquées ou déconnectées d'un compte. */
public interface SessionLineagesUseCase {

    boolean isRevoked(UserId user, UUID lineage);

    void revoke(UserId user, Set<UUID> lineages);
}

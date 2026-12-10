package fr.vlegall.seal.security.session;

import fr.vlegall.seal.common.UserId;
import java.util.Set;
import java.util.UUID;

/**
 * AUTH-54, ADR 0055 (décision 8) : lignées révoquées ou déconnectées d'un compte, tenues par le contexte
 * {@code authentication} : {@code security} n'en dépend pas (ADR 0008, règle 8).
 */
public interface RevokedLineages {

    /** Vrai si cette lignée du compte a été révoquée ou déconnectée. */
    boolean isRevoked(UserId user, UUID lineage);

    /** Inscrit ces lignées du compte. */
    void revoke(UserId user, Set<UUID> lineages);
}

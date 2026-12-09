package fr.vlegall.seal.authentication.domain.port.out;

import fr.vlegall.seal.common.UserId;
import java.time.Instant;
import java.util.Set;
import java.util.UUID;

/** {@code revoked_session_lineages} : lignées de session révoquées ou déconnectées (AUTH-54, ADR 0055). */
public interface RevokedLineageRepository {

    boolean contains(UserId user, UUID lineage);

    /** Inscrit ces lignées du compte ; une lignée déjà inscrite est ignorée. */
    void save(UserId user, Set<UUID> lineages, Instant now);

    /** AUTH-52 : oublie les lignées inscrites avant {@code limit}, dont aucune session ne peut plus vivre. */
    void purgeBefore(Instant limit);
}

package fr.vlegall.seal.friends.domain.port.out;

import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.friends.domain.model.Block;
import fr.vlegall.seal.friends.domain.model.UserPair;
import java.time.Instant;
import java.util.List;

/** Table {@code blocks}, écrite par FRD-12 (P1). */
public interface BlockRepository {

    /** FRD-03 : vrai si l'un des deux a bloqué l'autre. */
    boolean blockedEitherWay(UserPair pair);

    /** FRD-12 : pose le blocage ; faux s'il l'était déjà. */
    boolean block(UserId blocker, UserId blocked, Instant at);

    /** FRD-12 : lève le blocage, s'il existe. */
    void unblock(UserId blocker, UserId blocked);

    /** FRD-12 : blocages posés par {@code blocker}, du plus récent au plus ancien. */
    List<Block> blockedBy(UserId blocker);

    /** ACC-07 : efface les blocages posés par le compte ou le visant. */
    void forgetAllOf(UserId user);
}

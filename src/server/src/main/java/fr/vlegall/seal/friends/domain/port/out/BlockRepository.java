package fr.vlegall.seal.friends.domain.port.out;

import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.friends.domain.model.UserPair;

/** Table {@code blocks}, écrite par FRD-12 (P1). */
public interface BlockRepository {

    /** FRD-03 : vrai si l'un des deux a bloqué l'autre. */
    boolean blockedEitherWay(UserPair pair);

    /** ACC-07 : efface les blocages posés par le compte ou le visant. */
    void forgetAllOf(UserId user);
}

package fr.vlegall.seal.friends.application.port.in;

import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.friends.domain.model.BlockedUser;
import java.util.List;

/** FRD-12, ADR 0056 (décision 6) : comptes bloqués par {@code user}, du plus récent au plus ancien. */
public interface BlockedUsersQuery {

    List<BlockedUser> blocked(UserId user);
}

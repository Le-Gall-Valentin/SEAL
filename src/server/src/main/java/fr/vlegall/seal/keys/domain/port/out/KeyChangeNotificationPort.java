package fr.vlegall.seal.keys.domain.port.out;

import fr.vlegall.seal.common.UserId;
import java.util.Set;

/** KEY-34, ADR 0046 : {@code key.changed} {@code {userId}}, après la validation de la transaction. */
@FunctionalInterface
public interface KeyChangeNotificationPort {

    void changed(UserId owner, Set<UserId> contacts);
}

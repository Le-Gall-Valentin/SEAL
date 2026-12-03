package fr.vlegall.seal.conversations.domain.port.out;

import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.conversations.domain.model.SignedGroupOp;
import java.util.Set;

/** GRP-10, ADR 0051 (décision 5) : la trame {@code group.op}, après la transaction qui a journalisé l'opération. */
public interface GroupOpNotificationPort {

    void announce(Set<UserId> audience, SignedGroupOp op);
}

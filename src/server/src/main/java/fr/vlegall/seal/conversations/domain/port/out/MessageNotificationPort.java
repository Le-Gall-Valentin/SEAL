package fr.vlegall.seal.conversations.domain.port.out;

import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.conversations.domain.model.PostedMessage;
import java.util.Set;

/** MSG-27, ADR 0046 (point 1) : {@code msg.new}, après la validation de la transaction, aux membres actifs. */
@FunctionalInterface
public interface MessageNotificationPort {

    void posted(PostedMessage message, Set<UserId> members);
}

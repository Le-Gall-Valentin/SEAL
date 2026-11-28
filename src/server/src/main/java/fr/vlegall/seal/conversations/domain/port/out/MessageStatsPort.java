package fr.vlegall.seal.conversations.domain.port.out;

import fr.vlegall.seal.conversations.domain.model.ConversationId;
import fr.vlegall.seal.conversations.domain.model.Tally;
import java.time.Instant;
import java.util.Collection;
import java.util.Map;

/** FRD-10 : statistiques de messages par conversation, calculées par le contexte {@code messaging}. */
@FunctionalInterface
public interface MessageStatsPort {

    /** Une conversation sans message est absente. */
    Map<ConversationId, Tally> stats(Collection<ConversationId> ids, Instant since);
}

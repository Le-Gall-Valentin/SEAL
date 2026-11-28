package fr.vlegall.seal.conversations.infrastructure.messaging;

import fr.vlegall.seal.conversations.domain.model.ConversationId;
import fr.vlegall.seal.conversations.domain.model.Tally;
import fr.vlegall.seal.conversations.domain.port.out.MessageStatsPort;
import fr.vlegall.seal.messaging.application.port.in.ConversationStatsQuery;
import java.time.Instant;
import java.util.Collection;
import java.util.HashMap;
import java.util.Map;
import org.springframework.stereotype.Component;

/** FRD-10 : statistiques des conversations, demandées au contexte {@code messaging} (ADR 0008, règle 7). */
@Component
public class MessageStatsAdapter implements MessageStatsPort {

    private final ConversationStatsQuery stats;

    public MessageStatsAdapter(ConversationStatsQuery stats) {
        this.stats = stats;
    }

    @Override
    public Map<ConversationId, Tally> stats(Collection<ConversationId> ids, Instant since) {
        Map<ConversationId, Tally> tallies = new HashMap<>();
        stats.stats(ids.stream().map(ConversationId::value).toList(), since)
                .forEach((id, count) -> tallies.put(new ConversationId(id), new Tally(count.last(), count.count())));
        return tallies;
    }
}

package fr.vlegall.seal.messaging.application.handler;

import fr.vlegall.seal.common.ApplicationService;
import fr.vlegall.seal.messaging.application.port.in.ConversationStatsQuery;
import fr.vlegall.seal.messaging.application.port.in.InteractionCount;
import fr.vlegall.seal.messaging.domain.port.out.MessageRepository;
import java.time.Instant;
import java.util.Collection;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.stream.Collectors;
import org.springframework.transaction.annotation.Transactional;

@ApplicationService
public class ConversationStatsHandler implements ConversationStatsQuery {

    private final MessageRepository messages;

    public ConversationStatsHandler(MessageRepository messages) {
        this.messages = messages;
    }

    @Override
    @Transactional(readOnly = true)
    public Map<UUID, InteractionCount> stats(Collection<UUID> conversationIds, Instant since) {
        if (conversationIds.isEmpty()) {
            return Map.of();
        }
        return messages.stats(conversationIds, since).entrySet().stream()
                .collect(Collectors.toUnmodifiableMap(
                        Map.Entry::getKey,
                        entry -> new Count(
                                entry.getValue().last(), entry.getValue().count())));
    }

    private record Count(Optional<Instant> last, int count) implements InteractionCount {}
}

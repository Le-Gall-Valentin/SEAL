package fr.vlegall.seal.conversations.application.handler;

import fr.vlegall.seal.common.ApplicationService;
import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.conversations.application.port.in.DirectInteraction;
import fr.vlegall.seal.conversations.application.port.in.DirectInteractionsQuery;
import fr.vlegall.seal.conversations.domain.model.ConversationId;
import fr.vlegall.seal.conversations.domain.model.Tally;
import fr.vlegall.seal.conversations.domain.port.out.ConversationRepository;
import fr.vlegall.seal.conversations.domain.port.out.MessageStatsPort;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Collection;
import java.util.HashMap;
import java.util.Map;
import java.util.Optional;
import org.springframework.transaction.annotation.Transactional;

@ApplicationService
public class DirectInteractionsHandler implements DirectInteractionsQuery {

    /** FRD-10 : {@code interactionCount30d}. */
    static final Duration WINDOW = Duration.ofDays(30);

    private final ConversationRepository conversations;
    private final MessageStatsPort stats;
    private final Clock clock;

    public DirectInteractionsHandler(ConversationRepository conversations, MessageStatsPort stats, Clock clock) {
        this.conversations = conversations;
        this.stats = stats;
        this.clock = clock;
    }

    @Override
    @Transactional(readOnly = true)
    public Map<UserId, DirectInteraction> between(UserId user, Collection<UserId> friends) {
        Map<UserId, ConversationId> directs = conversations.directsWith(user, friends);
        Map<ConversationId, Tally> tallies =
                stats.stats(directs.values(), clock.instant().minus(WINDOW));
        Map<UserId, DirectInteraction> interactions = new HashMap<>();
        directs.forEach((friend, direct) -> {
            Tally tally = tallies.get(direct);
            if (tally != null) {
                interactions.put(friend, new Interaction(tally.last(), tally.count()));
            }
        });
        return interactions;
    }

    private record Interaction(Optional<Instant> last, int count30d) implements DirectInteraction {}
}

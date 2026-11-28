package fr.vlegall.seal.messaging.application.port.in;

import java.time.Instant;
import java.util.Collection;
import java.util.Map;
import java.util.UUID;

/** FRD-10, ADR 0046 : statistiques de messages par conversation ; une conversation sans message est absente. */
public interface ConversationStatsQuery {

    Map<UUID, InteractionCount> stats(Collection<UUID> conversationIds, Instant since);
}

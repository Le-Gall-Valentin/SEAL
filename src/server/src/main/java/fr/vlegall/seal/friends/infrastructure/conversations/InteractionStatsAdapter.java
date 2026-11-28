package fr.vlegall.seal.friends.infrastructure.conversations;

import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.conversations.application.port.in.DirectInteractionsQuery;
import fr.vlegall.seal.friends.domain.model.InteractionStats;
import fr.vlegall.seal.friends.domain.port.out.InteractionStatsPort;
import java.util.Collection;
import java.util.HashMap;
import java.util.Map;
import org.springframework.stereotype.Component;

/**
 * FRD-10, ADR 0046 : les statistiques d'interaction, comptées sur la conversation directe avec chaque ami, demandées au
 * contexte {@code conversations} par son port d'entrée (ADR 0008, règle 7).
 */
@Component
public class InteractionStatsAdapter implements InteractionStatsPort {

    private final DirectInteractionsQuery interactions;

    public InteractionStatsAdapter(DirectInteractionsQuery interactions) {
        this.interactions = interactions;
    }

    @Override
    public Map<UserId, InteractionStats> between(UserId user, Collection<UserId> friends) {
        Map<UserId, InteractionStats> stats = new HashMap<>();
        interactions
                .between(user, friends)
                .forEach((friend, interaction) ->
                        stats.put(friend, new InteractionStats(interaction.last(), interaction.count30d())));
        return stats;
    }
}

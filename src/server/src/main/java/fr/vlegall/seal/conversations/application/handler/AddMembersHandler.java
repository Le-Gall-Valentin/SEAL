package fr.vlegall.seal.conversations.application.handler;

import fr.vlegall.seal.common.ApplicationService;
import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.conversations.application.port.in.AddMembersUseCase;
import fr.vlegall.seal.conversations.domain.model.Conversation;
import fr.vlegall.seal.conversations.domain.model.ConversationException;
import fr.vlegall.seal.conversations.domain.model.ConversationId;
import fr.vlegall.seal.conversations.domain.model.ConversationSummary;
import fr.vlegall.seal.conversations.domain.model.GroupOpSignature;
import fr.vlegall.seal.conversations.domain.model.GroupOpType;
import fr.vlegall.seal.conversations.domain.port.out.ConversationRepository;
import java.time.Clock;
import java.time.Instant;
import java.util.Set;
import org.springframework.transaction.annotation.Transactional;

@ApplicationService
public class AddMembersHandler implements AddMembersUseCase {

    private final ConversationRepository conversations;
    private final ActiveFriends friends;
    private final ConversationSummaries summaries;
    private final GroupOps ops;
    private final Clock clock;

    public AddMembersHandler(
            ConversationRepository conversations,
            ActiveFriends friends,
            ConversationSummaries summaries,
            GroupOps ops,
            Clock clock) {
        this.conversations = conversations;
        this.friends = friends;
        this.summaries = summaries;
        this.ops = ops;
        this.clock = clock;
    }

    /**
     * GRP-03, GRP-10 : sous le verrou de la conversation, l'opération ADD signée (un membre actif parmi les arrivants est
     * refusé : l'opération signée ne s'amende pas), après l'amitié de chaque arrivant (FRD-21, GRP-14). Deux ajouts
     * simultanés ne passent pas tous deux : le second est périmé (GRP-11).
     */
    @Override
    @Transactional
    public ConversationSummary admit(UserId caller, ConversationId id, Set<UserId> newcomers, GroupOpSignature op) {
        Conversation before = conversations.lockForMember(id, caller).orElseThrow(ConversationException.NotFound::new);
        before.ensureGroup();
        // FRD-21 d'abord : un non-ami donne NOT_FRIENDS comme en P0, avant le contrôle de taille du journal.
        friends.require(caller, newcomers);
        GroupOps.Verified verified = ops.verify(
                id,
                caller,
                GroupOpType.ADD,
                newcomers.stream().sorted(UserId.POSTGRES_ORDER).toList(),
                "",
                op);
        Instant at = clock.instant();
        conversations.save(before, before.join(caller, newcomers, at), at);
        ops.record(verified);
        ops.announce(verified);
        // Relu tel que GET le rendra : ordre des membres et instants à la précision de la base.
        return summaries.of(caller, conversations.findForMember(id, caller).orElseThrow());
    }
}

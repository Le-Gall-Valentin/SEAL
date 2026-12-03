package fr.vlegall.seal.conversations.application.handler;

import fr.vlegall.seal.common.ApplicationService;
import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.conversations.application.port.in.CreateGroupUseCase;
import fr.vlegall.seal.conversations.domain.model.Conversation;
import fr.vlegall.seal.conversations.domain.model.ConversationException;
import fr.vlegall.seal.conversations.domain.model.ConversationId;
import fr.vlegall.seal.conversations.domain.model.ConversationSummary;
import fr.vlegall.seal.conversations.domain.model.GroupName;
import fr.vlegall.seal.conversations.domain.model.GroupOpSignature;
import fr.vlegall.seal.conversations.domain.model.GroupOpType;
import fr.vlegall.seal.conversations.domain.port.out.ConversationRepository;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Set;
import java.util.stream.Stream;
import org.springframework.transaction.annotation.Transactional;

@ApplicationService
public class CreateGroupHandler implements CreateGroupUseCase {

    private final ConversationRepository conversations;
    private final ActiveFriends friends;
    private final ConversationSummaries summaries;
    private final GroupOps ops;
    private final Clock clock;

    public CreateGroupHandler(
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
     * GRP-02, GRP-10 : identifiant UUIDv7 récent (ADR 0051, décision 1), CREATE signé du créateur avec tous les membres
     * initiaux, tous amis actifs (FRD-21) ; groupe, membres et journal en une transaction, sinon rien n'est écrit.
     */
    @Override
    @Transactional
    public ConversationSummary create(
            UserId creator, ConversationId id, String name, Set<UserId> memberIds, GroupOpSignature op) {
        GroupName groupName = GroupName.parse(name);
        Instant now = clock.instant();
        requireFreshV7(id, now);
        // FRD-21 d'abord : un non-ami, ou le créateur lui-même, donne NOT_FRIENDS comme en P0.
        friends.require(creator, memberIds);
        List<UserId> targets = Stream.concat(memberIds.stream(), Stream.of(creator))
                .sorted(UserId.POSTGRES_ORDER)
                .toList();
        GroupOps.Verified verified = ops.verify(id, creator, GroupOpType.CREATE, targets, groupName.value(), op);
        Conversation group = Conversation.group(id, creator, groupName, memberIds, now);
        if (!conversations.createGroup(group)) {
            throw new ConversationException.StaleGroupState(); // ADR 0051, décision 1 : identifiant déjà pris
        }
        ops.record(verified);
        ops.announce(verified);
        // Relu tel que GET le rendra : ordre des membres et instants à la précision de la base.
        return summaries.of(creator, conversations.findForMember(id, creator).orElseThrow());
    }

    /** ADR 0051, décision 1 : un UUIDv7 daté à moins de 5 minutes de l'horloge du serveur, comme MSG-25. */
    private static void requireFreshV7(ConversationId id, Instant now) {
        if (id.value().version() != 7) {
            throw new ConversationException.InvalidOp();
        }
        Instant stamped = Instant.ofEpochMilli(id.value().getMostSignificantBits() >>> 16);
        if (Duration.between(stamped, now).abs().compareTo(GroupOps.CLOCK_TOLERANCE) > 0) {
            throw new ConversationException.InvalidOp();
        }
    }
}

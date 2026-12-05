package fr.vlegall.seal.conversations.application.handler;

import fr.vlegall.seal.common.ApplicationService;
import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.conversations.application.port.in.ExcludeMemberUseCase;
import fr.vlegall.seal.conversations.domain.model.Conversation;
import fr.vlegall.seal.conversations.domain.model.ConversationException;
import fr.vlegall.seal.conversations.domain.model.ConversationId;
import fr.vlegall.seal.conversations.domain.model.GroupOpSignature;
import fr.vlegall.seal.conversations.domain.model.GroupOpType;
import fr.vlegall.seal.conversations.domain.port.out.ConversationRepository;
import java.time.Clock;
import java.util.List;
import org.springframework.transaction.annotation.Transactional;

@ApplicationService
public class ExcludeMemberHandler implements ExcludeMemberUseCase {

    private final ConversationRepository conversations;
    private final GroupOps ops;
    private final Clock clock;

    public ExcludeMemberHandler(ConversationRepository conversations, GroupOps ops, Clock clock) {
        this.conversations = conversations;
        this.ops = ops;
        this.clock = clock;
    }

    /** GRP-03, GRP-10 : sous le verrou ; 404 pour un non-membre (CNV-06), puis l'opération REMOVE signée. */
    @Override
    @Transactional
    public void exclude(UserId caller, ConversationId id, UserId target, GroupOpSignature op) {
        Conversation before = conversations.lockForMember(id, caller).orElseThrow(ConversationException.NotFound::new);
        before.ensureGroup();
        GroupOps.Verified verified = ops.verify(id, caller, GroupOpType.REMOVE, List.of(target), "", op);
        conversations.save(before, before.exclude(caller, target), clock.instant());
        ops.record(verified);
        // GRP-03 : les membres restants et le retiré, qui ne lira plus la suite.
        ops.announce(verified);
    }
}

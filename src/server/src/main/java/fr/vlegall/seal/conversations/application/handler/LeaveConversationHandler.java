package fr.vlegall.seal.conversations.application.handler;

import fr.vlegall.seal.common.ApplicationService;
import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.conversations.application.port.in.LeaveConversationUseCase;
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
public class LeaveConversationHandler implements LeaveConversationUseCase {

    private final ConversationRepository conversations;
    private final GroupOps ops;
    private final Clock clock;

    public LeaveConversationHandler(ConversationRepository conversations, GroupOps ops, Clock clock) {
        this.conversations = conversations;
        this.ops = ops;
        this.clock = clock;
    }

    /**
     * GRP-03, GRP-10 : sous le verrou, l'opération LEAVE signée, puis le départ et, s'il le faut, le successeur que
     * désigne le journal (ADR 0051, décision 6).
     */
    @Override
    @Transactional
    public void leave(UserId caller, ConversationId id, GroupOpSignature op) {
        Conversation before = conversations.lockForMember(id, caller).orElseThrow(ConversationException.NotFound::new);
        before.ensureGroup();
        GroupOps.Verified verified = ops.verify(id, caller, GroupOpType.LEAVE, List.of(), "", op);
        conversations.save(before, before.depart(caller, verified.after().admin()), clock.instant());
        ops.record(verified);
        // GRP-03 : les membres restants et celui qui part, sur ses autres appareils.
        ops.announce(verified);
    }
}

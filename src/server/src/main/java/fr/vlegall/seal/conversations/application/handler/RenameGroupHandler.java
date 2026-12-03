package fr.vlegall.seal.conversations.application.handler;

import fr.vlegall.seal.common.ApplicationService;
import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.conversations.application.port.in.RenameGroupUseCase;
import fr.vlegall.seal.conversations.domain.model.Conversation;
import fr.vlegall.seal.conversations.domain.model.ConversationException;
import fr.vlegall.seal.conversations.domain.model.ConversationId;
import fr.vlegall.seal.conversations.domain.model.ConversationSummary;
import fr.vlegall.seal.conversations.domain.model.GroupName;
import fr.vlegall.seal.conversations.domain.model.GroupOpSignature;
import fr.vlegall.seal.conversations.domain.model.GroupOpType;
import fr.vlegall.seal.conversations.domain.port.out.ConversationRepository;
import java.time.Clock;
import java.util.List;
import org.springframework.transaction.annotation.Transactional;

@ApplicationService
public class RenameGroupHandler implements RenameGroupUseCase {

    private final ConversationRepository conversations;
    private final ConversationSummaries summaries;
    private final GroupOps ops;
    private final Clock clock;

    public RenameGroupHandler(
            ConversationRepository conversations, ConversationSummaries summaries, GroupOps ops, Clock clock) {
        this.conversations = conversations;
        this.summaries = summaries;
        this.ops = ops;
        this.clock = clock;
    }

    /** GRP-03, GRP-10 : sous le verrou ; 404 pour un non-membre (CNV-06), puis le nom, puis l'opération RENAME signée. */
    @Override
    @Transactional
    public ConversationSummary rename(UserId caller, ConversationId id, String name, GroupOpSignature op) {
        Conversation before = conversations.lockForMember(id, caller).orElseThrow(ConversationException.NotFound::new);
        before.ensureGroup();
        GroupName groupName = GroupName.parse(name);
        GroupOps.Verified verified = ops.verify(id, caller, GroupOpType.RENAME, List.of(), groupName.value(), op);
        Conversation after = before.rename(caller, groupName);
        conversations.save(before, after, clock.instant());
        ops.record(verified);
        ops.announce(verified);
        return summaries.of(caller, after);
    }
}

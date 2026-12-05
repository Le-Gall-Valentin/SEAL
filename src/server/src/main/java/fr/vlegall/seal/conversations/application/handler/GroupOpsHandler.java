package fr.vlegall.seal.conversations.application.handler;

import fr.vlegall.seal.common.ApplicationService;
import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.conversations.application.port.in.GroupOpsQuery;
import fr.vlegall.seal.conversations.domain.model.ConversationException;
import fr.vlegall.seal.conversations.domain.model.ConversationId;
import fr.vlegall.seal.conversations.domain.model.GroupJournal;
import fr.vlegall.seal.conversations.domain.model.GroupOpsPage;
import fr.vlegall.seal.conversations.domain.model.SignedGroupOp;
import fr.vlegall.seal.conversations.domain.port.out.GroupOpRepository;
import java.util.List;
import java.util.OptionalLong;
import org.springframework.transaction.annotation.Transactional;

@ApplicationService
public class GroupOpsHandler implements GroupOpsQuery {

    private final GroupOpRepository journal;

    public GroupOpsHandler(GroupOpRepository journal) {
        this.journal = journal;
    }

    /**
     * GRP-12, CNV-07 : ce que {@code caller} peut lire se déduit du journal lui-même : tout, s'il est membre ; jusqu'à
     * l'opération qui l'a fait partir (LEAVE ou REMOVE), s'il l'a été ; rien sinon (404, CNV-06).
     */
    @Override
    @Transactional(readOnly = true)
    public GroupOpsPage ops(UserId caller, ConversationId id, long after, int limit) {
        List<SignedGroupOp> chain = journal.chain(id);
        long visibleUpTo = GroupJournal.readableUpTo(
                        caller, chain.stream().map(SignedGroupOp::op).toList())
                .orElseThrow(ConversationException.NotFound::new);
        List<SignedGroupOp> visible = chain.stream()
                .filter(signed -> signed.op().seq() > after && signed.op().seq() <= visibleUpTo)
                .toList();
        List<SignedGroupOp> page = visible.subList(0, Math.min(limit, visible.size()));
        return new GroupOpsPage(
                page,
                visible.size() > page.size()
                        ? OptionalLong.of(page.getLast().op().seq())
                        : OptionalLong.empty());
    }
}

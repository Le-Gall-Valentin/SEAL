package fr.vlegall.seal.conversations.application.handler;

import fr.vlegall.seal.common.ApplicationService;
import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.conversations.application.port.in.ReadPointerUseCase;
import fr.vlegall.seal.conversations.domain.model.ConversationException;
import fr.vlegall.seal.conversations.domain.model.ConversationId;
import fr.vlegall.seal.conversations.domain.port.out.ConversationRepository;
import org.springframework.transaction.annotation.Transactional;

@ApplicationService
public class ReadPointerHandler implements ReadPointerUseCase {

    private final ConversationRepository conversations;

    public ReadPointerHandler(ConversationRepository conversations) {
        this.conversations = conversations;
    }

    @Override
    @Transactional
    public void markRead(UserId member, ConversationId id, long upToServerSeq) {
        if (!conversations.markRead(id, member, upToServerSeq)) {
            throw new ConversationException.NotFound(); // CNV-06
        }
    }
}

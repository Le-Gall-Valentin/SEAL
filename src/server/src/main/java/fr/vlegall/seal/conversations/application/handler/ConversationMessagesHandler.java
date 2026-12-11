package fr.vlegall.seal.conversations.application.handler;

import fr.vlegall.seal.common.ApplicationService;
import fr.vlegall.seal.common.ErrorCode;
import fr.vlegall.seal.common.SealException;
import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.conversations.application.port.in.ConversationMessagesQuery;
import fr.vlegall.seal.conversations.domain.model.ConversationException;
import fr.vlegall.seal.conversations.domain.model.ConversationId;
import fr.vlegall.seal.conversations.domain.model.MessagesPage;
import fr.vlegall.seal.conversations.domain.model.ReadState;
import fr.vlegall.seal.conversations.domain.port.out.ConversationRepository;
import fr.vlegall.seal.conversations.domain.port.out.MessageHistoryPort;
import java.util.List;
import java.util.OptionalLong;
import org.springframework.transaction.annotation.Transactional;

@ApplicationService
public class ConversationMessagesHandler implements ConversationMessagesQuery {

    private final ConversationRepository conversations;
    private final MessageHistoryPort history;

    public ConversationMessagesHandler(ConversationRepository conversations, MessageHistoryPort history) {
        this.conversations = conversations;
        this.history = history;
    }

    /**
     * CNV-05 : {@code before} ou {@code after}, pas les deux ; CNV-06 : appartenance vérifiée ici ; GRP-05 : rien
     * d'avant l'arrivée du lecteur ; CNV-07 : un ancien membre lit la période ]{@code joinedSeq}, {@code leftSeq}] de sa
     * dernière appartenance, rien après.
     */
    @Override
    @Transactional(readOnly = true)
    public MessagesPage page(UserId reader, ConversationId id, OptionalLong before, OptionalLong after, int limit) {
        if (before.isPresent() && after.isPresent()) {
            throw new SealException(ErrorCode.VALIDATION_FAILED, "before", "after");
        }
        ReadState state = conversations.readStates(reader, List.of(id)).get(id);
        if (state == null) {
            throw new ConversationException.NotFound();
        }
        long floor = state.joinedSeq();
        long ceiling = state.ceilingSeq();
        if (before.isPresent()) {
            return history.before(id, floor, ceiling, before.getAsLong(), limit);
        }
        if (after.isPresent()) {
            return history.after(id, floor, ceiling, after.getAsLong(), limit);
        }
        return history.latest(id, floor, ceiling, limit);
    }
}

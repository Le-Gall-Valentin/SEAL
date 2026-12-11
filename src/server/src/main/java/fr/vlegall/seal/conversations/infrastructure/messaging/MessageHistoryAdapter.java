package fr.vlegall.seal.conversations.infrastructure.messaging;

import fr.vlegall.seal.conversations.domain.model.ConversationId;
import fr.vlegall.seal.conversations.domain.model.MessagesPage;
import fr.vlegall.seal.conversations.domain.port.out.MessageHistoryPort;
import fr.vlegall.seal.messaging.application.port.in.MessageHistoryQuery;
import org.springframework.stereotype.Component;

/** CNV-05 : l'historique, lu par le contexte {@code messaging} (ADR 0043, point 2). */
@Component
public class MessageHistoryAdapter implements MessageHistoryPort {

    private final MessageHistoryQuery history;

    public MessageHistoryAdapter(MessageHistoryQuery history) {
        this.history = history;
    }

    @Override
    public MessagesPage latest(ConversationId id, long floorSeq, long ceilingSeq, int limit) {
        return PostedMessages.page(history.latest(id.value(), floorSeq, ceilingSeq, limit));
    }

    @Override
    public MessagesPage before(ConversationId id, long floorSeq, long ceilingSeq, long before, int limit) {
        return PostedMessages.page(history.before(id.value(), floorSeq, ceilingSeq, before, limit));
    }

    @Override
    public MessagesPage after(ConversationId id, long floorSeq, long ceilingSeq, long after, int limit) {
        return PostedMessages.page(history.after(id.value(), floorSeq, ceilingSeq, after, limit));
    }
}

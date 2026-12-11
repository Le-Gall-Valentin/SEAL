package fr.vlegall.seal.messaging.application.handler;

import fr.vlegall.seal.common.ApplicationService;
import fr.vlegall.seal.messaging.application.port.in.MessageHistoryQuery;
import fr.vlegall.seal.messaging.application.port.in.MessagePage;
import fr.vlegall.seal.messaging.application.port.in.StoredMessage;
import fr.vlegall.seal.messaging.domain.model.Message;
import fr.vlegall.seal.messaging.domain.port.out.MessageRepository;
import java.util.List;
import java.util.OptionalLong;
import java.util.UUID;
import org.springframework.transaction.annotation.Transactional;

/** CNV-05, GRP-05 : chaque page lit un message de plus que demandé, pour savoir s'il en reste. */
@ApplicationService
public class MessageHistoryHandler implements MessageHistoryQuery {

    private final MessageRepository messages;

    public MessageHistoryHandler(MessageRepository messages) {
        this.messages = messages;
    }

    @Override
    @Transactional(readOnly = true)
    public MessagePage latest(UUID conversationId, long floorSeq, long ceilingSeq, int limit) {
        return before(conversationId, floorSeq, ceilingSeq, Long.MAX_VALUE, limit);
    }

    @Override
    @Transactional(readOnly = true)
    public MessagePage before(UUID conversationId, long floorSeq, long ceilingSeq, long before, int limit) {
        // CNV-07 : la borne haute exclue est le curseur, ou le message qui suit le départ.
        long high = before <= ceilingSeq ? before : ceilingSeq + 1;
        List<Message> rows = messages.newestBetween(conversationId, floorSeq, high, limit + 1);
        if (rows.size() <= limit) {
            return page(rows, OptionalLong.empty());
        }
        List<Message> kept = rows.subList(1, rows.size());
        return page(kept, OptionalLong.of(kept.getFirst().serverSeq()));
    }

    @Override
    @Transactional(readOnly = true)
    public MessagePage after(UUID conversationId, long floorSeq, long ceilingSeq, long after, int limit) {
        List<Message> rows = messages.oldestAfter(conversationId, Math.max(floorSeq, after), ceilingSeq, limit + 1);
        if (rows.size() <= limit) {
            return page(rows, OptionalLong.empty());
        }
        List<Message> kept = rows.subList(0, limit);
        return page(kept, OptionalLong.of(kept.getLast().serverSeq()));
    }

    private static MessagePage page(List<Message> rows, OptionalLong next) {
        List<StoredMessage> items =
                rows.stream().<StoredMessage>map(StoredMessageView::new).toList();
        return new Page(items, next);
    }

    private record Page(List<StoredMessage> items, OptionalLong next) implements MessagePage {

        private Page {
            items = List.copyOf(items);
        }
    }
}

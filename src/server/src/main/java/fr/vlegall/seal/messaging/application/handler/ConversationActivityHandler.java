package fr.vlegall.seal.messaging.application.handler;

import fr.vlegall.seal.common.ApplicationService;
import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.messaging.application.port.in.ConversationActivityQuery;
import fr.vlegall.seal.messaging.application.port.in.MessageActivity;
import fr.vlegall.seal.messaging.application.port.in.ReadWindow;
import fr.vlegall.seal.messaging.application.port.in.StoredMessage;
import fr.vlegall.seal.messaging.domain.model.ActivityWindow;
import fr.vlegall.seal.messaging.domain.port.out.MessageRepository;
import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.OptionalLong;
import java.util.UUID;
import org.springframework.transaction.annotation.Transactional;

@ApplicationService
public class ConversationActivityHandler implements ConversationActivityQuery {

    private final MessageRepository messages;

    public ConversationActivityHandler(MessageRepository messages) {
        this.messages = messages;
    }

    /** CNV-04 : au plus une page de la liste (50 conversations), lue en une requête. */
    @Override
    @Transactional(readOnly = true)
    public Map<UUID, MessageActivity> activity(UserId member, Collection<? extends ReadWindow> windows) {
        List<ActivityWindow> read = windows.stream()
                .map(window -> new ActivityWindow(
                        window.conversationId(),
                        window.joinedSeq(),
                        Math.max(window.joinedSeq(), window.lastReadSeq()),
                        window.ceilingSeq()))
                .toList();
        Map<UUID, MessageActivity> activities = new HashMap<>();
        messages.activity(member.value(), read)
                .forEach((id, found) -> activities.put(
                        id,
                        new Activity(
                                found.unreadCount(),
                                found.lastSenderSeq(),
                                found.last().map(StoredMessageView::new))));
        return activities;
    }

    private record Activity(long unreadCount, OptionalLong lastSenderSeq, Optional<StoredMessage> last)
            implements MessageActivity {}
}

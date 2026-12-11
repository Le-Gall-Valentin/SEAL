package fr.vlegall.seal.conversations.infrastructure.messaging;

import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.conversations.domain.model.Activity;
import fr.vlegall.seal.conversations.domain.model.ConversationId;
import fr.vlegall.seal.conversations.domain.model.ReadState;
import fr.vlegall.seal.conversations.domain.port.out.ConversationActivityPort;
import fr.vlegall.seal.messaging.application.port.in.ConversationActivityQuery;
import fr.vlegall.seal.messaging.application.port.in.ReadWindow;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.stereotype.Component;

/** CNV-04 : l'activité des conversations, calculée par le contexte {@code messaging} (ADR 0043, point 2). */
@Component
public class MessagingActivityAdapter implements ConversationActivityPort {

    private final ConversationActivityQuery activity;

    public MessagingActivityAdapter(ConversationActivityQuery activity) {
        this.activity = activity;
    }

    private record Window(UUID conversationId, long joinedSeq, long lastReadSeq, long ceilingSeq)
            implements ReadWindow {}

    @Override
    public Map<ConversationId, Activity> activityOf(UserId member, Map<ConversationId, ReadState> windows) {
        List<Window> asked = windows.entrySet().stream()
                .map(entry -> new Window(
                        entry.getKey().value(),
                        entry.getValue().joinedSeq(),
                        // CNV-07, ADR 0056 (décision 23) : aucun non-lu pour un ancien membre.
                        entry.getValue().unreadFloorSeq(),
                        entry.getValue().ceilingSeq()))
                .toList();
        Map<ConversationId, Activity> activities = new HashMap<>();
        activity.activity(member, asked)
                .forEach((id, found) -> activities.put(
                        new ConversationId(id),
                        new Activity(
                                found.unreadCount(),
                                found.lastSenderSeq(),
                                found.last().map(PostedMessages::posted))));
        return activities;
    }
}

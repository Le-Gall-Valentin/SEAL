package fr.vlegall.seal.conversations.infrastructure.ws;

import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.conversations.domain.model.ConversationId;
import fr.vlegall.seal.conversations.domain.port.out.TypingNotificationPort;
import fr.vlegall.seal.ws.application.port.in.NotifyUsersUseCase;
import java.util.Set;
import org.springframework.stereotype.Component;
import tools.jackson.databind.node.JsonNodeFactory;
import tools.jackson.databind.node.ObjectNode;

/** CNV-09, 12.2 : {@code typing} {@code {conversationId, userId}} à toutes les connexions des autres membres actifs. */
@Component
public class WsTypingNotificationAdapter implements TypingNotificationPort {

    static final String TYPE = "typing";

    private final NotifyUsersUseCase notifications;

    public WsTypingNotificationAdapter(NotifyUsersUseCase notifications) {
        this.notifications = notifications;
    }

    @Override
    public void typing(ConversationId conversation, UserId typist, Set<UserId> recipients) {
        ObjectNode payload = JsonNodeFactory.instance.objectNode();
        payload.put("conversationId", conversation.value().toString());
        payload.put("userId", typist.value().toString());
        notifications.announce(recipients, TYPE, payload);
    }
}

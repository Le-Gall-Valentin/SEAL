package fr.vlegall.seal.keys.infrastructure.ws;

import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.keys.domain.port.out.KeyChangeNotificationPort;
import fr.vlegall.seal.ws.application.port.in.NotifyUsersUseCase;
import java.util.Set;
import org.springframework.stereotype.Component;
import tools.jackson.databind.node.JsonNodeFactory;
import tools.jackson.databind.node.ObjectNode;

/** KEY-34, ADR 0043 (précisions), ADR 0046 : {@code key.changed} {@code {userId}}, l'identifiant seul (TRN-15). */
@Component
public class WsKeyChangeNotificationAdapter implements KeyChangeNotificationPort {

    static final String TYPE = "key.changed";

    private final NotifyUsersUseCase notifications;

    public WsKeyChangeNotificationAdapter(NotifyUsersUseCase notifications) {
        this.notifications = notifications;
    }

    @Override
    public void changed(UserId owner, Set<UserId> contacts) {
        if (contacts.isEmpty()) {
            return;
        }
        ObjectNode payload = JsonNodeFactory.instance.objectNode();
        payload.put("userId", owner.value().toString());
        notifications.announce(contacts, TYPE, payload);
    }
}

package fr.vlegall.seal.conversations.infrastructure.ws;

import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.conversations.domain.model.PostedMessage;
import fr.vlegall.seal.conversations.domain.port.out.MessageNotificationPort;
import fr.vlegall.seal.conversations.infrastructure.web.dto.TimestampTokenView;
import fr.vlegall.seal.ws.application.port.in.NotifyUsersUseCase;
import java.util.Set;
import org.springframework.stereotype.Component;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ObjectNode;

/**
 * MSG-27, ADR 0046 (point 1), NR-03 : {@code msg.new} porte le message, {@code {conversationId, serverSeq,
 * serverReceivedAt, envelope, timestampToken}}, à toutes les connexions des membres actifs, émetteur compris, après la
 * validation de la transaction. Le jeton s'écrit par le mappeur de l'API, donc comme dans l'historique.
 */
@Component
public class WsMessageNotificationAdapter implements MessageNotificationPort {

    static final String TYPE = "msg.new";

    private final NotifyUsersUseCase notifications;
    private final JsonMapper json;

    public WsMessageNotificationAdapter(NotifyUsersUseCase notifications, JsonMapper json) {
        this.notifications = notifications;
        this.json = json.rebuild().build(); // copie propre : le mappeur partagé n'est pas exposé (EI_EXPOSE_REP2)
    }

    @Override
    public void posted(PostedMessage message, Set<UserId> members) {
        ObjectNode payload = json.createObjectNode();
        payload.put("conversationId", message.conversationId().value().toString());
        payload.put("serverSeq", message.serverSeq());
        payload.put("serverReceivedAt", message.serverReceivedAt().toString());
        payload.set("envelope", json.readTree(message.envelopeJson()));
        payload.set("timestampToken", json.valueToTree(TimestampTokenView.of(message))); // NR-03
        notifications.announce(members, TYPE, payload);
    }
}

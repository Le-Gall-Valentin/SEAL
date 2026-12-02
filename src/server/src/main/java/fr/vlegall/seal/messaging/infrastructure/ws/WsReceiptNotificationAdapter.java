package fr.vlegall.seal.messaging.infrastructure.ws;

import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.messaging.domain.model.SignedReceipt;
import fr.vlegall.seal.messaging.domain.port.out.ReceiptNotificationPort;
import fr.vlegall.seal.messaging.infrastructure.web.dto.ReceiptView;
import fr.vlegall.seal.ws.application.port.in.NotifyUsersUseCase;
import java.util.List;
import java.util.Set;
import org.springframework.stereotype.Component;
import tools.jackson.databind.node.ArrayNode;
import tools.jackson.databind.node.JsonNodeFactory;
import tools.jackson.databind.node.ObjectNode;

/** NR-05 : {@code receipt.new} {@code {receipts}} à toutes les connexions de l'émetteur, après la transaction. */
@Component
public class WsReceiptNotificationAdapter implements ReceiptNotificationPort {

    static final String TYPE = "receipt.new";

    private final NotifyUsersUseCase notifications;

    public WsReceiptNotificationAdapter(NotifyUsersUseCase notifications) {
        this.notifications = notifications;
    }

    @Override
    public void relay(UserId sender, List<SignedReceipt> receipts) {
        ObjectNode payload = JsonNodeFactory.instance.objectNode();
        ArrayNode items = payload.putArray("receipts");
        receipts.forEach(receipt -> items.add(ReceiptView.of(receipt).toJson()));
        notifications.announce(Set.of(sender), TYPE, payload);
    }
}

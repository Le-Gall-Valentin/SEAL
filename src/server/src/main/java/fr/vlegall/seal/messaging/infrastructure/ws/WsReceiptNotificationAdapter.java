package fr.vlegall.seal.messaging.infrastructure.ws;

import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.messaging.domain.model.SignedReceipt;
import fr.vlegall.seal.messaging.domain.port.out.ReceiptNotificationPort;
import fr.vlegall.seal.messaging.infrastructure.web.dto.ReceiptView;
import fr.vlegall.seal.ws.application.port.in.NotifyUsersUseCase;
import java.util.List;
import java.util.Set;
import org.springframework.stereotype.Component;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ArrayNode;
import tools.jackson.databind.node.ObjectNode;

/**
 * NR-05 : {@code receipt.new} {@code {receipts}} à toutes les connexions de l'émetteur, après la transaction ; chaque
 * accusé s'écrit par le mappeur de l'API, donc comme {@code GET /messages/{id}/receipts}.
 */
@Component
public class WsReceiptNotificationAdapter implements ReceiptNotificationPort {

    static final String TYPE = "receipt.new";

    private final NotifyUsersUseCase notifications;
    private final JsonMapper json;

    public WsReceiptNotificationAdapter(NotifyUsersUseCase notifications, JsonMapper json) {
        this.notifications = notifications;
        this.json = json.rebuild().build(); // copie propre : le mappeur partagé n'est pas exposé (EI_EXPOSE_REP2)
    }

    @Override
    public void relay(UserId sender, List<SignedReceipt> receipts) {
        ObjectNode payload = json.createObjectNode();
        ArrayNode items = payload.putArray("receipts");
        receipts.forEach(receipt -> items.add(json.<ObjectNode>valueToTree(ReceiptView.of(receipt))));
        notifications.announce(Set.of(sender), TYPE, payload);
    }
}

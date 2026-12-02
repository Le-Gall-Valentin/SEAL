package fr.vlegall.seal.messaging.infrastructure.ws;

import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.messaging.application.ReceiptReader;
import fr.vlegall.seal.messaging.application.port.in.SubmitReceiptsUseCase;
import fr.vlegall.seal.ws.application.port.in.InboundFrameHandler;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.node.JsonNodeFactory;

/**
 * NR-04, NR-05 : la trame {@code receipt.send}, un lot de 1 à 50 accusés signés (ADR 0049, décision 10), accusée par
 * {@code ack}. Née d'une réception et non d'une action de l'utilisateur, elle ne prolonge jamais la session (AUTH-52,
 * ADR 0049, décision 9).
 */
@Component
public class SendReceiptsFrame implements InboundFrameHandler {

    static final String TYPE = "receipt.send";

    private final SubmitReceiptsUseCase receipts;

    public SendReceiptsFrame(SubmitReceiptsUseCase receipts) {
        this.receipts = receipts;
    }

    @Override
    public String type() {
        return TYPE;
    }

    @Override
    public boolean userAction() {
        return false;
    }

    @Override
    public JsonNode handle(UserId user, JsonNode payload) {
        receipts.submit(user, ReceiptReader.read(user, payload));
        return JsonNodeFactory.instance.objectNode();
    }
}

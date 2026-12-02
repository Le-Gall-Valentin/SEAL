package fr.vlegall.seal.messaging.application.handler;

import fr.vlegall.seal.common.ApplicationService;
import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.messaging.application.port.in.ReceiptsQuery;
import fr.vlegall.seal.messaging.domain.model.MessageException;
import fr.vlegall.seal.messaging.domain.model.SignedReceipt;
import fr.vlegall.seal.messaging.domain.port.out.MessageRepository;
import fr.vlegall.seal.messaging.domain.port.out.ReceiptRepository;
import java.util.List;
import java.util.UUID;
import org.springframework.transaction.annotation.Transactional;

@ApplicationService
public class ReceiptsHandler implements ReceiptsQuery {

    private final MessageRepository messages;
    private final ReceiptRepository receipts;

    public ReceiptsHandler(MessageRepository messages, ReceiptRepository receipts) {
        this.messages = messages;
        this.receipts = receipts;
    }

    /** SEC-03 : contrôle d'accès ici ; un message d'un autre émetteur répond comme un message inconnu (404). */
    @Override
    @Transactional(readOnly = true)
    public List<SignedReceipt> forMessage(UserId reader, UUID messageId) {
        messages.find(messageId)
                .filter(message -> message.senderId().equals(reader.value()))
                .orElseThrow(MessageException.NotFound::new);
        return receipts.forMessage(messageId);
    }
}

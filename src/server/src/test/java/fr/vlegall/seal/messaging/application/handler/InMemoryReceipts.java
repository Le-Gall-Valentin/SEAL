package fr.vlegall.seal.messaging.application.handler;

import fr.vlegall.seal.messaging.domain.model.SignedReceipt;
import fr.vlegall.seal.messaging.domain.port.out.ReceiptRepository;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

/** Table receipts en mémoire : un accusé par message, destinataire et type (clé primaire). */
final class InMemoryReceipts implements ReceiptRepository {

    final List<SignedReceipt> stored = new ArrayList<>();

    @Override
    public boolean store(SignedReceipt receipt) {
        boolean duplicate = stored.stream()
                .anyMatch(existing ->
                        existing.receipt().messageId().equals(receipt.receipt().messageId())
                                && existing.receipt()
                                        .recipientId()
                                        .equals(receipt.receipt().recipientId())
                                && existing.receipt().kind()
                                        == receipt.receipt().kind());
        if (duplicate) {
            return false;
        }
        stored.add(receipt);
        return true;
    }

    @Override
    public List<SignedReceipt> forMessage(UUID messageId) {
        return stored.stream()
                .filter(receipt -> receipt.receipt().messageId().equals(messageId))
                .toList();
    }
}

package fr.vlegall.seal.messaging.domain.port.out;

import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.messaging.domain.model.SignedReceipt;
import java.util.List;

/** NR-05 : relais des accusés à toutes les connexions de l'émetteur des messages ({@code receipt.new}). */
@FunctionalInterface
public interface ReceiptNotificationPort {

    void relay(UserId sender, List<SignedReceipt> receipts);
}

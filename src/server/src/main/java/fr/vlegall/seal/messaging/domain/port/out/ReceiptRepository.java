package fr.vlegall.seal.messaging.domain.port.out;

import fr.vlegall.seal.messaging.domain.model.SignedReceipt;
import java.util.List;
import java.util.UUID;

/** Table {@code receipts} (CDC 13), dans la transaction de l'appelant. */
public interface ReceiptRepository {

    /** NR-05 : faux, sans erreur, si le destinataire a déjà un accusé de ce type pour ce message (clé primaire). */
    boolean store(SignedReceipt receipt);

    /** NR-05 : les accusés d'un message, dans l'ordre de leur arrivée. */
    List<SignedReceipt> forMessage(UUID messageId);
}

package fr.vlegall.seal.messaging.application.port.in;

import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.messaging.domain.model.SignedReceipt;
import java.util.List;
import java.util.UUID;

/**
 * NR-05 : les accusés d'un message, pour son seul émetteur (ADR 0049, décision 13) ; tout autre compte, ou un message
 * inconnu, reçoit {@code NOT_FOUND}.
 */
public interface ReceiptsQuery {

    List<SignedReceipt> forMessage(UserId reader, UUID messageId);
}

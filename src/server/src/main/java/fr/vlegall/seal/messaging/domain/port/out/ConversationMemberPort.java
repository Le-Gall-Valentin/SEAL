package fr.vlegall.seal.messaging.domain.port.out;

import fr.vlegall.seal.common.UserId;
import java.util.UUID;

/**
 * CNV-07, ADR 0056 (décision 24) : l'appartenance active à une conversation, demandée au contexte {@code
 * conversations} ; un ancien membre n'accuse plus rien.
 */
@FunctionalInterface
public interface ConversationMemberPort {

    boolean activeMember(UserId user, UUID conversationId);
}

package fr.vlegall.seal.conversations.domain.port.out;

import fr.vlegall.seal.conversations.domain.model.ConversationId;
import fr.vlegall.seal.conversations.domain.model.MessagesPage;

/**
 * CNV-05, GRP-05, CNV-07 : historique lu par le contexte {@code messaging}, après {@code floorSeq} (arrivée du lecteur)
 * et jusqu'à {@code ceilingSeq} inclus (son départ, ou {@link Long#MAX_VALUE} s'il est actif).
 */
public interface MessageHistoryPort {

    MessagesPage latest(ConversationId id, long floorSeq, long ceilingSeq, int limit);

    MessagesPage before(ConversationId id, long floorSeq, long ceilingSeq, long before, int limit);

    MessagesPage after(ConversationId id, long floorSeq, long ceilingSeq, long after, int limit);
}

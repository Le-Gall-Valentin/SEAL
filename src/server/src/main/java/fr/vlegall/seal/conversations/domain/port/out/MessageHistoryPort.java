package fr.vlegall.seal.conversations.domain.port.out;

import fr.vlegall.seal.conversations.domain.model.ConversationId;
import fr.vlegall.seal.conversations.domain.model.MessagesPage;

/** CNV-05, GRP-05 : historique lu par le contexte {@code messaging}, après {@code floorSeq} (arrivée du lecteur). */
public interface MessageHistoryPort {

    MessagesPage latest(ConversationId id, long floorSeq, int limit);

    MessagesPage before(ConversationId id, long floorSeq, long before, int limit);

    MessagesPage after(ConversationId id, long floorSeq, long after, int limit);
}

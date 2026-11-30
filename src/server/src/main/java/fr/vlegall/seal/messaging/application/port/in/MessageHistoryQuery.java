package fr.vlegall.seal.messaging.application.port.in;

import java.util.UUID;

/**
 * CNV-05, GRP-05 : historique d'une conversation, limité aux messages de {@code serverSeq} supérieur à {@code floorSeq}
 * (l'arrivée du lecteur, ADR 0043, point 9). Bornes exclues ; l'appelant a vérifié l'appartenance (CNV-06).
 */
public interface MessageHistoryQuery {

    /** Les {@code limit} derniers messages. */
    MessagePage latest(UUID conversationId, long floorSeq, int limit);

    /** Les {@code limit} messages qui précèdent {@code before}. */
    MessagePage before(UUID conversationId, long floorSeq, long before, int limit);

    /** Les {@code limit} messages qui suivent {@code after}, pour rattraper (TRN-15). */
    MessagePage after(UUID conversationId, long floorSeq, long after, int limit);
}

package fr.vlegall.seal.conversations.application.port.in;

import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.conversations.domain.model.ConversationId;

/** CNV-08 en P0 (ADR 0043, point 8 ; ADR 0046) : avance le pointeur de lecture ; un non-membre reçoit 404. */
public interface ReadPointerUseCase {

    void markRead(UserId member, ConversationId id, long upToServerSeq);
}

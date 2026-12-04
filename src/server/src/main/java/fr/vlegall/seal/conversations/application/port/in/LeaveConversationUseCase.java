package fr.vlegall.seal.conversations.application.port.in;

import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.conversations.domain.model.ConversationId;
import fr.vlegall.seal.conversations.domain.model.GroupOpSignature;

/**
 * GRP-03, GRP-10 : un membre quitte un groupe par l'opération LEAVE signée ; sans administrateur, le membre arrivé au plus
 * petit seq du journal le devient (ADR 0051, décision 6).
 */
public interface LeaveConversationUseCase {

    void leave(UserId caller, ConversationId id, GroupOpSignature op);
}

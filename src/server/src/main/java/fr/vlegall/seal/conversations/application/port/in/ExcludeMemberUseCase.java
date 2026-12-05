package fr.vlegall.seal.conversations.application.port.in;

import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.conversations.domain.model.ConversationId;
import fr.vlegall.seal.conversations.domain.model.GroupOpSignature;

/** GRP-03, GRP-10 : l'administrateur retire un membre, par l'opération REMOVE signée. */
public interface ExcludeMemberUseCase {

    void exclude(UserId caller, ConversationId id, UserId target, GroupOpSignature op);
}

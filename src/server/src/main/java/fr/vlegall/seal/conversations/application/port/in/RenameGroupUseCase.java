package fr.vlegall.seal.conversations.application.port.in;

import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.conversations.domain.model.ConversationId;
import fr.vlegall.seal.conversations.domain.model.ConversationSummary;
import fr.vlegall.seal.conversations.domain.model.GroupOpSignature;

/** GRP-03, GRP-10 : l'administrateur renomme le groupe, par l'opération RENAME signée. */
public interface RenameGroupUseCase {

    ConversationSummary rename(UserId caller, ConversationId id, String name, GroupOpSignature op);
}

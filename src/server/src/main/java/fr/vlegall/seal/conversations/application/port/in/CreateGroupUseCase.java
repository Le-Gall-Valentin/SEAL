package fr.vlegall.seal.conversations.application.port.in;

import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.conversations.domain.model.ConversationId;
import fr.vlegall.seal.conversations.domain.model.ConversationSummary;
import fr.vlegall.seal.conversations.domain.model.GroupOpSignature;
import java.util.Set;

/**
 * CNV-03, GRP-01, GRP-02, FRD-21, GRP-10 : créer un groupe avec ses membres initiaux, tous amis du créateur, par
 * l'opération CREATE signée ; {@code id} est tiré par le client (ADR 0051, décision 1).
 */
public interface CreateGroupUseCase {

    ConversationSummary create(
            UserId creator, ConversationId id, String name, Set<UserId> memberIds, GroupOpSignature op);
}

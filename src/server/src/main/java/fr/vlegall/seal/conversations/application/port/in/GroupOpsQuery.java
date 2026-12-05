package fr.vlegall.seal.conversations.application.port.in;

import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.conversations.domain.model.ConversationId;
import fr.vlegall.seal.conversations.domain.model.GroupOpsPage;

/**
 * GRP-12, CNV-07 (ADR 0051, décision 5) : le journal signé d'un groupe, page par page ; un membre le lit en entier, un
 * ancien membre jusqu'à son départ ; tout autre compte reçoit 404, comme pour une conversation directe, sans journal.
 */
public interface GroupOpsQuery {

    /** Les opérations de {@code seq} supérieur à {@code after}, {@code limit} au plus (1 à 50). */
    GroupOpsPage ops(UserId caller, ConversationId id, long after, int limit);
}

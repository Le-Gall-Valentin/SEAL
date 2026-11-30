package fr.vlegall.seal.conversations.domain.port.out;

import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.conversations.domain.model.Activity;
import fr.vlegall.seal.conversations.domain.model.ConversationId;
import fr.vlegall.seal.conversations.domain.model.ReadState;
import java.util.Map;

/** CNV-04 : non-lus, dernier {@code senderSeq} de {@code member} et dernier message visible (ADR 0046). */
@FunctionalInterface
public interface ConversationActivityPort {

    /** Une conversation absente de la réponse n'a aucune activité ({@link Activity#NONE}). */
    Map<ConversationId, Activity> activityOf(UserId member, Map<ConversationId, ReadState> windows);
}

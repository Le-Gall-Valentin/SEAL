package fr.vlegall.seal.conversations.application.port.in;

import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.conversations.domain.model.ConversationId;
import fr.vlegall.seal.conversations.domain.model.MessagesPage;
import java.util.OptionalLong;

/**
 * CNV-05, CNV-06, GRP-05, CNV-07 : historique d'une conversation de {@code reader}, à partir de son arrivée et, s'il
 * est parti, jusqu'à son départ. Au plus un des deux curseurs ; un compte qui n'a jamais été membre reçoit 404.
 */
public interface ConversationMessagesQuery {

    MessagesPage page(UserId reader, ConversationId id, OptionalLong before, OptionalLong after, int limit);
}

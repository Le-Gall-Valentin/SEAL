package fr.vlegall.seal.messaging.application.port.in;

import fr.vlegall.seal.common.UserId;
import java.util.Collection;
import java.util.Map;
import java.util.UUID;

/**
 * CNV-04 : l'activité de chaque conversation vue par {@code member}. Les non-lus comptent les messages des autres de
 * {@code serverSeq} supérieur à son arrivée et à son pointeur ; le dernier message visible suit son arrivée.
 */
public interface ConversationActivityQuery {

    Map<UUID, MessageActivity> activity(UserId member, Collection<? extends ReadWindow> windows);
}

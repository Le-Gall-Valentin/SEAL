package fr.vlegall.seal.messaging.domain.port.out;

import fr.vlegall.seal.messaging.domain.model.ActivityWindow;
import fr.vlegall.seal.messaging.domain.model.ConversationActivity;
import fr.vlegall.seal.messaging.domain.model.ConversationStats;
import fr.vlegall.seal.messaging.domain.model.Message;
import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.OptionalLong;
import java.util.UUID;

/** Table {@code messages} (CDC 13), dans la transaction de l'appelant. */
public interface MessageRepository {

    /** ADR 0046 (point 3) : le plus grand {@code senderSeq} de {@code sender} dans la conversation. */
    OptionalLong lastSenderSeq(UUID conversationId, UUID sender);

    /** NR-05 : le message de cet identifiant. */
    Optional<Message> find(UUID messageId);

    /** MSG-25 : faux, sans erreur, si le {@code messageId} ou le couple émetteur et {@code senderSeq} existe déjà. */
    boolean store(Message message);

    /** CNV-05 : jusqu'à {@code limit} messages de {@code serverSeq} dans ]low, high[, les plus récents, triés croissants. */
    List<Message> newestBetween(UUID conversationId, long low, long high, int limit);

    /**
     * CNV-05, CNV-07 : jusqu'à {@code limit} messages de {@code serverSeq} dans ]low, ceiling], les plus anciens, triés
     * croissants.
     */
    List<Message> oldestAfter(UUID conversationId, long low, long ceiling, int limit);

    /**
     * CNV-04 : l'activité de chaque fenêtre, en une lecture : non-lus des autres que {@code member}, dernier
     * {@code senderSeq} de {@code member} et dernier message visible.
     */
    Map<UUID, ConversationActivity> activity(UUID member, List<ActivityWindow> windows);

    /** FRD-10 : par conversation, date du dernier message et nombre de messages reçus depuis {@code since}. */
    Map<UUID, ConversationStats> stats(Collection<UUID> conversationIds, Instant since);
}

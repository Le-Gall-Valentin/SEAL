package fr.vlegall.seal.messaging.application.handler;

import fr.vlegall.seal.messaging.domain.model.ActivityWindow;
import fr.vlegall.seal.messaging.domain.model.ConversationActivity;
import fr.vlegall.seal.messaging.domain.model.ConversationStats;
import fr.vlegall.seal.messaging.domain.model.Message;
import fr.vlegall.seal.messaging.domain.port.out.MessageRepository;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.OptionalLong;
import java.util.UUID;

/** Table messages en mémoire, avec ses deux unicités (clé primaire, émetteur et senderSeq). */
final class InMemoryMessages implements MessageRepository {

    /** Lectures par identifiant, pour compter celles d'un lot (ADR 0049, décision 10). */
    int finds;

    final List<Message> stored = new ArrayList<>();

    private List<Message> of(UUID conversationId) {
        return stored.stream()
                .filter(message -> message.conversationId().equals(conversationId))
                .sorted(Comparator.comparingLong(Message::serverSeq))
                .toList();
    }

    @Override
    public OptionalLong lastSenderSeq(UUID conversationId, UUID sender) {
        return of(conversationId).stream()
                .filter(message -> message.senderId().equals(sender))
                .mapToLong(Message::senderSeq)
                .max();
    }

    @Override
    public Optional<Message> find(UUID messageId) {
        finds++;
        return stored.stream()
                .filter(message -> message.messageId().equals(messageId))
                .findFirst();
    }

    @Override
    public boolean store(Message message) {
        boolean duplicate = stored.stream()
                .anyMatch(existing -> existing.messageId().equals(message.messageId())
                        || (existing.conversationId().equals(message.conversationId())
                                && existing.senderId().equals(message.senderId())
                                && existing.senderSeq() == message.senderSeq()));
        if (duplicate) {
            return false;
        }
        stored.add(message);
        return true;
    }

    @Override
    public List<Message> newestBetween(UUID conversationId, long low, long high, int limit) {
        List<Message> range = of(conversationId).stream()
                .filter(message -> message.serverSeq() > low && message.serverSeq() < high)
                .toList();
        return range.subList(Math.max(0, range.size() - limit), range.size());
    }

    @Override
    public List<Message> oldestAfter(UUID conversationId, long low, long ceiling, int limit) {
        return of(conversationId).stream()
                .filter(message -> message.serverSeq() > low && message.serverSeq() <= ceiling)
                .limit(limit)
                .toList();
    }

    @Override
    public Map<UUID, ConversationActivity> activity(UUID member, List<ActivityWindow> windows) {
        Map<UUID, ConversationActivity> activities = new HashMap<>();
        for (ActivityWindow window : windows) {
            List<Message> messages = of(window.conversationId());
            activities.put(
                    window.conversationId(),
                    new ConversationActivity(
                            messages.stream()
                                    .filter(message -> message.serverSeq() > window.unreadFloor()
                                            && message.serverSeq() <= window.ceilingSeq()
                                            && !message.senderId().equals(member))
                                    .count(),
                            lastSenderSeq(window.conversationId(), member),
                            messages.stream()
                                    .filter(message -> message.serverSeq() > window.joinedSeq()
                                            && message.serverSeq() <= window.ceilingSeq())
                                    .reduce((first, second) -> second)));
        }
        return activities;
    }

    @Override
    public Map<UUID, ConversationStats> stats(Collection<UUID> conversationIds, Instant since) {
        Map<UUID, ConversationStats> stats = new HashMap<>();
        for (UUID id : conversationIds) {
            List<Message> messages = of(id);
            if (!messages.isEmpty()) {
                stats.put(
                        id, new ConversationStats(Optional.of(messages.getLast().serverReceivedAt()), (int)
                                messages.stream()
                                        .filter(message ->
                                                !message.serverReceivedAt().isBefore(since))
                                        .count()));
            }
        }
        return stats;
    }
}

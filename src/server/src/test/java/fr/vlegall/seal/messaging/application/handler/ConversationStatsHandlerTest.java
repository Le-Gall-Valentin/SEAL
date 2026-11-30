package fr.vlegall.seal.messaging.application.handler;

import static fr.vlegall.seal.messaging.application.handler.MessagingFixtures.ALICE;
import static fr.vlegall.seal.messaging.application.handler.MessagingFixtures.BOB;
import static fr.vlegall.seal.messaging.application.handler.MessagingFixtures.CONVERSATION;
import static fr.vlegall.seal.messaging.application.handler.MessagingFixtures.NOW;
import static fr.vlegall.seal.messaging.application.handler.MessagingFixtures.OTHER;
import static fr.vlegall.seal.messaging.application.handler.MessagingFixtures.message;
import static org.assertj.core.api.Assertions.assertThat;

import fr.vlegall.seal.messaging.application.port.in.InteractionCount;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

@DisplayName("FRD-10 : statistiques d'interaction")
class ConversationStatsHandlerTest {

    private final InMemoryMessages messages = new InMemoryMessages();
    private final ConversationStatsHandler handler = new ConversationStatsHandler(messages);

    @Test
    @DisplayName(
            "FRD-10 : dernier message et messages reçus depuis la date, bornes comprises ; conversation vide absente")
    void frd10LastAndCountSince() {
        Instant since = NOW.minus(Duration.ofDays(30));
        messages.store(message(CONVERSATION, 1, ALICE, 1, since.minusMillis(1)));
        messages.store(message(CONVERSATION, 2, BOB, 1, since));
        messages.store(message(CONVERSATION, 3, ALICE, 2, NOW));

        Map<UUID, InteractionCount> counted = handler.stats(List.of(CONVERSATION, OTHER), since);

        assertThat(counted).containsOnlyKeys(CONVERSATION);
        assertThat(counted.get(CONVERSATION).count()).isEqualTo(2);
        assertThat(counted.get(CONVERSATION).last()).hasValue(NOW);
    }

    @Test
    @DisplayName("FRD-10 : aucune conversation, aucune lecture")
    void frd10NoConversation() {
        assertThat(handler.stats(List.of(), NOW)).isEmpty();
    }
}

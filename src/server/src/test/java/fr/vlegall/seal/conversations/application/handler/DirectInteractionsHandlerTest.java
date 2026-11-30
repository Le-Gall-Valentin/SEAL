package fr.vlegall.seal.conversations.application.handler;

import static org.assertj.core.api.Assertions.assertThat;

import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.conversations.application.port.in.DirectInteraction;
import fr.vlegall.seal.conversations.domain.model.ConversationId;
import fr.vlegall.seal.conversations.domain.model.DirectKey;
import fr.vlegall.seal.conversations.domain.model.Tally;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

@DisplayName("FRD-10 : interactions en direct avec les amis")
class DirectInteractionsHandlerTest {

    private final InMemoryConversations store = new InMemoryConversations();
    private final List<Instant> since = new ArrayList<>();
    private final UserId alice = store.person("alice");
    private final UserId bob = store.person("bob");
    private final UserId carol = store.person("carol");
    private final UserId dave = store.person("dave");

    private ConversationId direct(UserId other) {
        store.repository().createDirect(DirectKey.of(alice, other), alice, other, InMemoryConversations.NOW);
        return store.repository()
                .findDirect(DirectKey.of(alice, other))
                .orElseThrow()
                .id();
    }

    @Test
    @DisplayName("FRD-10 : la fenêtre part de 30 jours avant l'horloge ; chaque ami reçoit le compte de sa directe, un"
            + " ami sans message ni directe n'apparaît pas")
    void frd10ThirtyDaysWindowPerFriend() {
        ConversationId withBob = direct(bob);
        direct(carol);
        Instant last = InMemoryConversations.NOW.minus(Duration.ofHours(2));
        DirectInteractionsHandler handler = new DirectInteractionsHandler(
                store.repository(),
                (ids, from) -> {
                    since.add(from);
                    return Map.of(withBob, new Tally(Optional.of(last), 3));
                },
                store.clock);

        Map<UserId, DirectInteraction> found = handler.between(alice, List.of(bob, carol, dave));

        assertThat(since).containsExactly(InMemoryConversations.NOW.minus(Duration.ofDays(30)));
        assertThat(found).containsOnlyKeys(bob);
        assertThat(found.get(bob).count30d()).isEqualTo(3);
        assertThat(found.get(bob).last()).hasValue(last);
    }
}

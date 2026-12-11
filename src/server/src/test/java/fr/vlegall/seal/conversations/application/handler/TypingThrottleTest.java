package fr.vlegall.seal.conversations.application.handler;

import static org.assertj.core.api.Assertions.assertThat;

import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.conversations.domain.model.ConversationId;
import fr.vlegall.seal.support.MutableClock;
import java.time.Duration;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

@DisplayName("CNV-09, ADR 0056 (décision 7) : fenêtre de 3 secondes de la frappe")
class TypingThrottleTest {

    private final MutableClock clock = MutableClock.fixedAt(InMemoryConversations.NOW);
    private final TypingThrottle throttle = new TypingThrottle(clock);
    private final ConversationId conversation = new ConversationId(UUID.randomUUID());
    private final UserId alice = new UserId(UUID.randomUUID());
    private final UserId bob = new UserId(UUID.randomUUID());

    @Test
    @DisplayName("CNV-09 : une trame par 3 secondes, par compte et par conversation")
    void cnv09OnePerWindow() {
        assertThat(throttle.allow(alice, conversation)).isTrue();
        clock.advance(Duration.ofMillis(2_999));
        assertThat(throttle.allow(alice, conversation)).isFalse();
        assertThat(throttle.allow(bob, conversation)).isTrue();
        clock.advance(Duration.ofMillis(1));
        assertThat(throttle.allow(alice, conversation)).isTrue();
    }

    @Test
    @DisplayName("CNV-09 : les fenêtres échues sont oubliées ; la mémoire reste bornée par les auteurs récents")
    void cnv09ExpiredWindowsAreForgotten() {
        throttle.allow(alice, conversation);
        throttle.allow(bob, conversation);
        assertThat(throttle.size()).isEqualTo(2);

        clock.advance(Duration.ofSeconds(3));
        throttle.allow(alice, conversation);

        assertThat(throttle.size()).isEqualTo(1);
    }
}

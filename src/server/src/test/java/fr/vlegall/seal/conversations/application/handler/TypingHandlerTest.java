package fr.vlegall.seal.conversations.application.handler;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.assertj.core.api.Assertions.tuple;

import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.conversations.domain.model.ConversationException;
import fr.vlegall.seal.conversations.domain.model.ConversationId;
import fr.vlegall.seal.conversations.domain.model.DirectKey;
import fr.vlegall.seal.support.MutableClock;
import java.time.Duration;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

@DisplayName("CNV-09, ADR 0056 (décision 7) : indicateur de frappe")
class TypingHandlerTest {

    /** Une trame relayée : la conversation, l'auteur et les destinataires. */
    private record Relayed(ConversationId conversation, UserId typist, Set<UserId> recipients) {}

    private final InMemoryConversations store = new InMemoryConversations();
    private final GroupActions groups = new GroupActions(store);
    private final MutableClock clock = MutableClock.fixedAt(InMemoryConversations.NOW);
    private final Set<UserId> silenced = new HashSet<>();
    private final List<Relayed> relayed = new ArrayList<>();
    private final TypingHandler handler = new TypingHandler(
            store.repository(),
            store.friendshipPort(),
            user -> !silenced.contains(user),
            (conversation, typist, recipients) -> relayed.add(new Relayed(conversation, typist, recipients)),
            clock);
    private final UserId alice = store.person("alice");
    private final UserId bob = store.person("bob");
    private final UserId carol = store.person("carol");

    TypingHandlerTest() {
        store.befriend(alice, bob);
        store.befriend(alice, carol);
    }

    private ConversationId direct() {
        store.repository().createDirect(DirectKey.of(alice, bob), alice, bob, InMemoryConversations.NOW);
        return store.repository()
                .findDirect(DirectKey.of(alice, bob))
                .orElseThrow()
                .id();
    }

    @Test
    @DisplayName("CNV-09 : relayée aux autres membres actifs seulement, avec l'auteur")
    void cnv09RelayedToTheOtherActiveMembers() {
        ConversationId group = groups.create(alice, "Ski", Set.of(bob, carol)).id();
        groups.leave(carol, group);

        handler.typing(alice, group);

        assertThat(relayed).containsExactly(new Relayed(group, alice, Set.of(bob)));
    }

    @Test
    @DisplayName("CNV-09, CNV-06, CNV-07 : un ancien membre ou un inconnu reçoit NotFound, sans relais")
    void cnv09FormerMemberAndStrangerAreNotFound() {
        ConversationId group = groups.create(alice, "Ski", Set.of(bob, carol)).id();
        groups.leave(carol, group);
        UserId mallory = store.person("mallory");

        assertThatThrownBy(() -> handler.typing(carol, group)).isInstanceOf(ConversationException.NotFound.class);
        assertThatThrownBy(() -> handler.typing(mallory, group)).isInstanceOf(ConversationException.NotFound.class);
        assertThat(relayed).isEmpty();
    }

    @Test
    @DisplayName("CNV-09, ACC-06 : préférence coupée, rien n'est relayé ; la frappe des autres arrive toujours")
    void cnv09SilencedTypistRelaysNothing() {
        ConversationId group = groups.create(alice, "Ski", Set.of(bob)).id();
        silenced.add(alice);

        handler.typing(alice, group);
        handler.typing(bob, group);

        assertThat(relayed).containsExactly(new Relayed(group, bob, Set.of(alice)));
    }

    @Test
    @DisplayName("CNV-09 : dans une directe entre amis, relayée à l'autre")
    void cnv09DirectBetweenFriendsIsRelayed() {
        ConversationId direct = direct();

        handler.typing(alice, direct);

        assertThat(relayed).containsExactly(new Relayed(direct, alice, Set.of(bob)));
    }

    @Test
    @DisplayName("CNV-09 : seul membre restant d'un groupe, rien n'est relayé, sans erreur")
    void cnv09LoneMemberRelaysNothing() {
        ConversationId group = groups.create(alice, "Ski", Set.of(bob)).id();
        groups.leave(bob, group);

        handler.typing(alice, group);

        assertThat(relayed).isEmpty();
    }

    @Test
    @DisplayName("CNV-09, FRD-12 : dans une directe bloquée ou sans amitié, rien n'est relayé, sans erreur")
    void cnv09DirectWithoutFriendshipRelaysNothing() {
        ConversationId direct = direct();
        store.unfriend(alice, bob);

        handler.typing(alice, direct);

        assertThat(relayed).isEmpty();
    }

    @Test
    @DisplayName("CNV-09 : au plus une trame relayée par 3 secondes, par compte et par conversation")
    void cnv09AtMostOneFramePerThreeSeconds() {
        ConversationId group = groups.create(alice, "Ski", Set.of(bob)).id();
        ConversationId other = groups.create(alice, "Raquette", Set.of(bob)).id();

        handler.typing(alice, group);
        clock.advance(Duration.ofMillis(2_999));
        handler.typing(alice, group);
        handler.typing(alice, other);
        handler.typing(bob, group);
        clock.advance(Duration.ofMillis(1));
        handler.typing(alice, group);

        assertThat(relayed)
                .extracting(Relayed::conversation, Relayed::typist)
                .containsExactly(tuple(group, alice), tuple(other, alice), tuple(group, bob), tuple(group, alice));
    }
}

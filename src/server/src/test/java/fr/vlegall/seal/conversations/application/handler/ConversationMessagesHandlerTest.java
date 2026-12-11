package fr.vlegall.seal.conversations.application.handler;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import fr.vlegall.seal.common.ErrorCode;
import fr.vlegall.seal.common.SealException;
import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.conversations.domain.model.ConversationException;
import fr.vlegall.seal.conversations.domain.model.ConversationId;
import fr.vlegall.seal.conversations.domain.model.DirectKey;
import fr.vlegall.seal.conversations.domain.model.MessagesPage;
import fr.vlegall.seal.conversations.domain.port.out.MessageHistoryPort;
import java.util.ArrayList;
import java.util.List;
import java.util.OptionalLong;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

@DisplayName("CNV-05, CNV-06 : historique d'une conversation")
class ConversationMessagesHandlerTest {

    private static final MessagesPage EMPTY = new MessagesPage(List.of(), OptionalLong.empty());

    private final InMemoryConversations store = new InMemoryConversations();
    private final List<String> calls = new ArrayList<>();
    private final ConversationMessagesHandler handler = new ConversationMessagesHandler(
            store.repository(),
            new MessageHistoryPort() {
                @Override
                public MessagesPage latest(ConversationId id, long floorSeq, long ceilingSeq, int limit) {
                    calls.add("latest/" + floorSeq + "/" + ceiling(ceilingSeq) + "/" + limit);
                    return EMPTY;
                }

                @Override
                public MessagesPage before(ConversationId id, long floorSeq, long ceilingSeq, long before, int limit) {
                    calls.add("before/" + floorSeq + "/" + ceiling(ceilingSeq) + "/" + before + "/" + limit);
                    return EMPTY;
                }

                @Override
                public MessagesPage after(ConversationId id, long floorSeq, long ceilingSeq, long after, int limit) {
                    calls.add("after/" + floorSeq + "/" + ceiling(ceilingSeq) + "/" + after + "/" + limit);
                    return EMPTY;
                }
            },
            store.journalRepository());
    private final GroupActions groups = new GroupActions(store);
    private final UserId alice = store.person("alice");
    private final UserId bob = store.person("bob");

    /** Un membre actif n'a pas de plafond : « ∞ ». */
    private static String ceiling(long ceilingSeq) {
        return ceilingSeq == Long.MAX_VALUE ? "∞" : Long.toString(ceilingSeq);
    }

    private ConversationId direct() {
        store.repository().createDirect(DirectKey.of(alice, bob), alice, bob, InMemoryConversations.NOW);
        return store.repository()
                .findDirect(DirectKey.of(alice, bob))
                .orElseThrow()
                .id();
    }

    @Test
    @DisplayName("CNV-05, GRP-05 : chaque sens part de l'arrivée du lecteur ; sans curseur, les derniers")
    void cnv05EachDirectionFromTheArrival() {
        ConversationId id = direct();
        store.joinedSeqs.put(List.of(id, alice), 4L);

        handler.page(alice, id, OptionalLong.empty(), OptionalLong.empty(), 50);
        handler.page(alice, id, OptionalLong.of(9), OptionalLong.empty(), 20);
        handler.page(alice, id, OptionalLong.empty(), OptionalLong.of(6), 10);

        assertThat(calls).containsExactly("latest/4/∞/50", "before/4/∞/9/20", "after/4/∞/6/10");
    }

    @Test
    @DisplayName("CNV-06 : un non-membre ou une conversation inconnue rendent NotFound, sans lecture")
    void cnv06NonMemberIsNotFound() {
        ConversationId id = direct();
        UserId mallory = store.person("mallory");

        assertThatThrownBy(() -> handler.page(mallory, id, OptionalLong.empty(), OptionalLong.empty(), 50))
                .isInstanceOf(ConversationException.NotFound.class);
        assertThatThrownBy(() -> handler.page(
                        alice, new ConversationId(UUID.randomUUID()), OptionalLong.empty(), OptionalLong.empty(), 50))
                .isInstanceOf(ConversationException.NotFound.class);
        assertThat(calls).isEmpty();
    }

    @Test
    @DisplayName("CNV-05, SEC-01 : before et after ensemble refusés par VALIDATION_FAILED, sans lecture")
    void cnv05BothCursorsAreRefused() {
        ConversationId id = direct();

        assertThatThrownBy(() -> handler.page(alice, id, OptionalLong.of(9), OptionalLong.of(2), 50))
                .isInstanceOfSatisfying(
                        SealException.class,
                        refused -> assertThat(refused.code()).isEqualTo(ErrorCode.VALIDATION_FAILED));
        assertThat(calls).isEmpty();
    }

    @Test
    @DisplayName("CNV-07 : un ancien membre lit la période ]joinedSeq, leftSeq] de sa dernière appartenance")
    void cnv07FormerMemberReadsUpToDeparture() {
        store.befriend(alice, bob);
        ConversationId group = groups.create(alice, "Ski", Set.of(bob)).id();
        store.repository().allocateServerSeq(group);
        store.repository().allocateServerSeq(group);
        groups.leave(bob, group);
        store.repository().allocateServerSeq(group);

        handler.page(bob, group, OptionalLong.empty(), OptionalLong.empty(), 50);
        handler.page(bob, group, OptionalLong.empty(), OptionalLong.of(2), 10);
        handler.page(alice, group, OptionalLong.empty(), OptionalLong.empty(), 50);

        assertThat(calls).containsExactly("latest/0/2/50", "after/0/2/2/10", "latest/0/∞/50");
    }

    @Test
    @DisplayName("CNV-07, ADR 0056 (décision 29) : sans journal qui dise son départ, un ancien membre ne lit rien")
    void cnv07FormerMemberWithoutJournalReadsNothing() {
        store.befriend(alice, bob);
        ConversationId group = groups.create(alice, "Ski", Set.of(bob)).id();
        groups.leave(bob, group);
        store.dropJournal(group);

        assertThatThrownBy(() -> handler.page(bob, group, OptionalLong.empty(), OptionalLong.empty(), 50))
                .isInstanceOf(ConversationException.NotFound.class);
        handler.page(alice, group, OptionalLong.empty(), OptionalLong.empty(), 50);
        assertThat(calls).containsExactly("latest/0/∞/50");
    }
}

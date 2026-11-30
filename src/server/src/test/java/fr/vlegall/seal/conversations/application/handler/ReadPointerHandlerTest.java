package fr.vlegall.seal.conversations.application.handler;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.conversations.domain.model.ConversationException;
import fr.vlegall.seal.conversations.domain.model.ConversationId;
import fr.vlegall.seal.conversations.domain.model.DirectKey;
import java.util.List;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

@DisplayName("CNV-08 : pointeur de lecture")
class ReadPointerHandlerTest {

    private final InMemoryConversations store = new InMemoryConversations();
    private final ReadPointerHandler handler = new ReadPointerHandler(store.repository());
    private final UserId alice = store.person("alice");
    private final UserId bob = store.person("bob");

    private ConversationId direct() {
        store.repository().createDirect(DirectKey.of(alice, bob), alice, bob, InMemoryConversations.NOW);
        return store.repository()
                .findDirect(DirectKey.of(alice, bob))
                .orElseThrow()
                .id();
    }

    @Test
    @DisplayName("CNV-08 : le pointeur d'un membre avance, ne recule pas et ne dépasse pas lastServerSeq")
    void cnv08PointerMovesForward() {
        ConversationId id = direct();
        store.repository().allocateServerSeq(id);
        store.repository().allocateServerSeq(id);

        handler.markRead(alice, id, 1);
        handler.markRead(alice, id, 0);
        assertThat(store.readPointers.get(List.of(id, alice))).isEqualTo(1);
        handler.markRead(alice, id, 99);
        assertThat(store.readPointers.get(List.of(id, alice))).isEqualTo(2);
    }

    @Test
    @DisplayName("CNV-06 : un non-membre reçoit NotFound et ne laisse aucun pointeur")
    void cnv06NonMemberIsNotFound() {
        ConversationId id = direct();
        UserId mallory = store.person("mallory");

        assertThatThrownBy(() -> handler.markRead(mallory, id, 1)).isInstanceOf(ConversationException.NotFound.class);
        assertThat(store.readPointers).isEmpty();
    }
}

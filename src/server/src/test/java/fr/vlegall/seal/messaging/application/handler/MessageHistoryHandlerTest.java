package fr.vlegall.seal.messaging.application.handler;

import static fr.vlegall.seal.messaging.application.handler.MessagingFixtures.CONVERSATION;
import static org.assertj.core.api.Assertions.assertThat;

import fr.vlegall.seal.messaging.application.port.in.MessagePage;
import fr.vlegall.seal.messaging.application.port.in.StoredMessage;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

@DisplayName("CNV-05 : pages de l'historique")
class MessageHistoryHandlerTest {

    private final InMemoryMessages messages = new InMemoryMessages();
    private final MessageHistoryHandler handler = new MessageHistoryHandler(messages);

    @BeforeEach
    void setUp() {
        MessagingFixtures.fill(messages, 7);
    }

    private static List<Long> seqs(MessagePage page) {
        return page.items().stream().map(StoredMessage::serverSeq).toList();
    }

    @Test
    @DisplayName("CNV-05 : les derniers, puis en arrière par before, curseur au plus ancien rendu, null à la fin")
    void cnv05Backwards() {
        MessagePage latest = handler.latest(CONVERSATION, 0, 3);
        MessagePage older = handler.before(CONVERSATION, 0, 5, 3);
        MessagePage oldest = handler.before(CONVERSATION, 0, 2, 3);

        assertThat(seqs(latest)).containsExactly(5L, 6L, 7L);
        assertThat(latest.next()).hasValue(5);
        assertThat(seqs(older)).containsExactly(2L, 3L, 4L);
        assertThat(older.next()).hasValue(2);
        assertThat(seqs(oldest)).containsExactly(1L);
        assertThat(oldest.next()).isEmpty();
    }

    @Test
    @DisplayName("CNV-05 : en avant par after, curseur au plus récent rendu ; une page exacte n'a pas de suite")
    void cnv05Forwards() {
        MessagePage newer = handler.after(CONVERSATION, 0, 2, 3);
        MessagePage exact = handler.after(CONVERSATION, 0, 4, 3);

        assertThat(seqs(newer)).containsExactly(3L, 4L, 5L);
        assertThat(newer.next()).hasValue(5);
        assertThat(seqs(exact)).containsExactly(5L, 6L, 7L);
        assertThat(exact.next()).isEmpty();
    }

    @Test
    @DisplayName("GRP-05 : rien d'avant l'arrivée du lecteur, quel que soit le curseur")
    void grp05FloorBoundsEveryDirection() {
        assertThat(seqs(handler.latest(CONVERSATION, 4, 50))).containsExactly(5L, 6L, 7L);
        assertThat(seqs(handler.before(CONVERSATION, 4, 6, 50))).containsExactly(5L);
        assertThat(handler.before(CONVERSATION, 4, 6, 50).next()).isEmpty();
        assertThat(seqs(handler.after(CONVERSATION, 4, 0, 50))).containsExactly(5L, 6L, 7L);
    }
}

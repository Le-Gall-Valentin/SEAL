package fr.vlegall.seal.messaging.application.handler;

import static fr.vlegall.seal.messaging.application.handler.MessagingFixtures.ALICE;
import static fr.vlegall.seal.messaging.application.handler.MessagingFixtures.CONVERSATION;
import static fr.vlegall.seal.messaging.application.handler.MessagingFixtures.OTHER;
import static org.assertj.core.api.Assertions.assertThat;

import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.messaging.application.port.in.MessageActivity;
import fr.vlegall.seal.messaging.application.port.in.ReadWindow;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

@DisplayName("CNV-04 : activité des conversations de la liste")
class ConversationActivityHandlerTest {

    private final InMemoryMessages messages = new InMemoryMessages();
    private final ConversationActivityHandler handler = new ConversationActivityHandler(messages);

    private record Window(UUID conversationId, long joinedSeq, long lastReadSeq, long ceilingSeq)
            implements ReadWindow {}

    @Test
    @DisplayName(
            "CNV-04 : non-lus des autres au-delà du pointeur, dernier senderSeq du membre, dernier message visible")
    void cnv04ActivityAfterThePointer() {
        MessagingFixtures.fill(messages, 6);

        Map<UUID, MessageActivity> seen = handler.activity(
                new UserId(ALICE),
                List.of(new Window(CONVERSATION, 0, 2, Long.MAX_VALUE), new Window(OTHER, 0, 0, Long.MAX_VALUE)));

        MessageActivity activity = seen.get(CONVERSATION);
        assertThat(activity.unreadCount()).as("messages de Bob 4 et 6").isEqualTo(2);
        assertThat(activity.lastSenderSeq()).hasValue(5);
        assertThat(activity.last())
                .hasValueSatisfying(last -> assertThat(last.serverSeq()).isEqualTo(6));
        assertThat(seen.get(OTHER).last()).isEmpty();
        assertThat(seen.get(OTHER).lastSenderSeq()).isEmpty();
    }

    @Test
    @DisplayName("GRP-05, CNV-04 : un pointeur en deçà de l'arrivée ne compte rien d'avant elle ; arrivé après tout,"
            + " aucun aperçu")
    void grp05NothingBeforeTheArrival() {
        MessagingFixtures.fill(messages, 6);

        MessageActivity late = handler.activity(
                        new UserId(ALICE), List.of(new Window(CONVERSATION, 4, 0, Long.MAX_VALUE)))
                .get(CONVERSATION);
        MessageActivity after = handler.activity(
                        new UserId(ALICE), List.of(new Window(CONVERSATION, 6, 0, Long.MAX_VALUE)))
                .get(CONVERSATION);

        assertThat(late.unreadCount()).as("seul le message 6 de Bob").isEqualTo(1);
        assertThat(after.unreadCount()).isZero();
        assertThat(after.last()).isEmpty();
    }

    @Test
    @DisplayName("CNV-04 : aucune fenêtre, aucune activité")
    void cnv04NoWindow() {
        assertThat(handler.activity(new UserId(ALICE), List.of())).isEmpty();
    }

    @Test
    @DisplayName("CNV-07 : parti au message 4, ni non-lu ni aperçu d'après son départ")
    void cnv07NothingAfterTheDeparture() {
        MessagingFixtures.fill(messages, 6);

        MessageActivity gone = handler.activity(new UserId(ALICE), List.of(new Window(CONVERSATION, 0, 0, 4)))
                .get(CONVERSATION);

        assertThat(gone.unreadCount()).as("messages de Bob 2 et 4").isEqualTo(2);
        assertThat(gone.last())
                .hasValueSatisfying(last -> assertThat(last.serverSeq()).isEqualTo(4));
    }
}

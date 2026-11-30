package fr.vlegall.seal.messaging.domain.model;

import java.util.Objects;
import java.util.Optional;
import java.util.OptionalLong;

/** CNV-04 : non-lus du membre, son dernier {@code senderSeq} et le dernier message qu'il voit. */
public record ConversationActivity(long unreadCount, OptionalLong lastSenderSeq, Optional<Message> last) {

    public ConversationActivity {
        Objects.requireNonNull(lastSenderSeq, "lastSenderSeq");
        Objects.requireNonNull(last, "last");
        if (unreadCount < 0) {
            throw new IllegalArgumentException("nombre de non-lus négatif");
        }
    }
}

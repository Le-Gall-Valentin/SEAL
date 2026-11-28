package fr.vlegall.seal.conversations.domain.model;

import java.util.Objects;
import java.util.Optional;
import java.util.OptionalLong;

/**
 * CNV-04 : activité d'une conversation pour un membre, calculée sur les messages (ADR 0046) : non-lus, dernier
 * {@code senderSeq} du membre, dernier message visible.
 */
public record Activity(long unreadCount, OptionalLong lastSenderSeq, Optional<PostedMessage> last) {

    /** Aucun message : 0 non-lu, aucun {@code senderSeq}, aucun dernier message. */
    public static final Activity NONE = new Activity(0, OptionalLong.empty(), Optional.empty());

    public Activity {
        Objects.requireNonNull(lastSenderSeq, "lastSenderSeq");
        Objects.requireNonNull(last, "last");
    }

    /** Sans dernier message. */
    public Activity(long unreadCount, OptionalLong lastSenderSeq) {
        this(unreadCount, lastSenderSeq, Optional.empty());
    }
}

package fr.vlegall.seal.messaging.application.port.in;

import java.util.Optional;
import java.util.OptionalLong;

/** CNV-04 : non-lus, dernier {@code senderSeq} du membre et dernier message visible d'une conversation (ADR 0046). */
public interface MessageActivity {

    long unreadCount();

    OptionalLong lastSenderSeq();

    Optional<StoredMessage> last();
}

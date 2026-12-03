package fr.vlegall.seal.conversations.domain.model;

import java.time.Instant;
import java.util.Objects;
import java.util.UUID;

/** MSG-27, CNV-05 : un message stocké, tel que l'historique, la liste et {@code msg.new} le rendent (ADR 0046). */
public record PostedMessage(
        UUID messageId,
        ConversationId conversationId,
        long serverSeq,
        Instant serverReceivedAt,
        String envelopeJson,
        MessageStamp stamp) {

    public PostedMessage {
        Objects.requireNonNull(messageId, "messageId");
        Objects.requireNonNull(conversationId, "conversationId");
        Objects.requireNonNull(serverReceivedAt, "serverReceivedAt");
        Objects.requireNonNull(envelopeJson, "envelopeJson");
        Objects.requireNonNull(stamp, "stamp"); // NR-03 : aucun message sans jeton (ADR 0049, décision 5)
    }

    /** SEC-21 : les identifiants, jamais l'enveloppe. */
    @Override
    public String toString() {
        return "PostedMessage[messageId=" + messageId + ", conversationId=" + conversationId + ", serverSeq="
                + serverSeq + ", serverReceivedAt=" + serverReceivedAt + "]";
    }
}

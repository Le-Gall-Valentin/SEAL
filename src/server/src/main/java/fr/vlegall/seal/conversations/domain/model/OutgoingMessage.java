package fr.vlegall.seal.conversations.domain.model;

import fr.vlegall.seal.common.UserId;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;

/**
 * MSG-20 à MSG-23 : un message à envoyer, tel que l'orchestrateur le voit : l'en-tête de son enveloppe contrôlée
 * (contexte {@code messaging}), le {@code senderSeq} déclaré (ADR 0043, point 6) et l'enveloppe en JSON, opaque.
 */
public record OutgoingMessage(
        UUID messageId,
        ConversationId conversationId,
        UserId sender,
        Set<UserId> recipients,
        long senderSeq,
        String envelopeJson) {

    public OutgoingMessage {
        Objects.requireNonNull(messageId, "messageId");
        Objects.requireNonNull(conversationId, "conversationId");
        Objects.requireNonNull(sender, "sender");
        recipients = Set.copyOf(recipients);
        Objects.requireNonNull(envelopeJson, "envelopeJson");
    }

    /** SEC-21 : les identifiants, jamais l'enveloppe. */
    @Override
    public String toString() {
        return "OutgoingMessage[messageId=" + messageId + ", conversationId=" + conversationId + ", sender=" + sender
                + ", recipients=" + recipients.size() + ", senderSeq=" + senderSeq + "]";
    }
}

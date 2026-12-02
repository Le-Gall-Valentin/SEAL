package fr.vlegall.seal.messaging.application.handler;

import fr.vlegall.seal.messaging.application.port.in.StoredMessage;
import fr.vlegall.seal.messaging.domain.model.Message;
import java.time.Instant;
import java.util.UUID;

/** Un message stocké, vu des autres contextes (ADR 0008). */
record StoredMessageView(Message message) implements StoredMessage {

    @Override
    public UUID messageId() {
        return message.messageId();
    }

    @Override
    public UUID conversationId() {
        return message.conversationId();
    }

    @Override
    public long serverSeq() {
        return message.serverSeq();
    }

    @Override
    public Instant serverReceivedAt() {
        return message.serverReceivedAt();
    }

    @Override
    public String envelopeJson() {
        return message.envelopeJson();
    }

    @Override
    public UUID senderId() {
        return message.senderId();
    }

    @Override
    public byte[] envelopeHash() {
        return message.envelopeHash();
    }

    @Override
    public byte[] timestampSignature() {
        return message.timestamp().signature();
    }
}

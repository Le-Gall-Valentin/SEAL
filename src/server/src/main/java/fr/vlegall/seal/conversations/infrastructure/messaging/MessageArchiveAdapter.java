package fr.vlegall.seal.conversations.infrastructure.messaging;

import fr.vlegall.seal.conversations.domain.model.OutgoingMessage;
import fr.vlegall.seal.conversations.domain.model.PostedMessage;
import fr.vlegall.seal.conversations.domain.port.out.MessageArchivePort;
import fr.vlegall.seal.messaging.application.port.in.StoreMessageUseCase;
import java.time.Instant;
import org.springframework.stereotype.Component;

/** MSG-24, MSG-25, MSG-27 : fait stocker le message par le contexte {@code messaging} (ADR 0043, point 2). */
@Component
public class MessageArchiveAdapter implements MessageArchivePort {

    private final StoreMessageUseCase messages;

    public MessageArchiveAdapter(StoreMessageUseCase messages) {
        this.messages = messages;
    }

    @Override
    public PostedMessage store(OutgoingMessage message, long serverSeq, Instant at) {
        return MessagingMessages.posted(messages.store(message.envelopeJson(), message.senderSeq(), serverSeq, at));
    }
}

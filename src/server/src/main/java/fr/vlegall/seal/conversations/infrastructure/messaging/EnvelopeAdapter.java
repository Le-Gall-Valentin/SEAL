package fr.vlegall.seal.conversations.infrastructure.messaging;

import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.conversations.domain.model.ConversationId;
import fr.vlegall.seal.conversations.domain.model.OutgoingMessage;
import fr.vlegall.seal.conversations.domain.port.out.EnvelopePort;
import fr.vlegall.seal.messaging.application.port.in.EnvelopeHeader;
import fr.vlegall.seal.messaging.application.port.in.EnvelopeQuery;
import java.time.Instant;
import java.util.stream.Collectors;
import org.springframework.stereotype.Component;

/** MSG-21, MSG-25 : fait lire l'enveloppe par le contexte {@code messaging}, par son port d'entrée (ADR 0008, règle 7). */
@Component
public class EnvelopeAdapter implements EnvelopePort {

    private final EnvelopeQuery envelopes;

    public EnvelopeAdapter(EnvelopeQuery envelopes) {
        this.envelopes = envelopes;
    }

    @Override
    public OutgoingMessage read(String envelopeJson, long senderSeq, Instant now) {
        EnvelopeHeader header = envelopes.read(envelopeJson, now);
        return new OutgoingMessage(
                header.messageId(),
                new ConversationId(header.conversationId()),
                new UserId(header.senderId()),
                header.recipientIds().stream().map(UserId::new).collect(Collectors.toSet()),
                senderSeq,
                header.json());
    }
}

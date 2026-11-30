package fr.vlegall.seal.messaging.application.handler;

import fr.vlegall.seal.messaging.application.port.in.EnvelopeHeader;
import fr.vlegall.seal.messaging.domain.model.VisibleEnvelope;
import java.util.Set;
import java.util.UUID;

/** L'en-tête d'une enveloppe contrôlée, vu de l'orchestrateur de l'envoi (ADR 0043, point 2). */
record EnvelopeHeaderView(VisibleEnvelope envelope) implements EnvelopeHeader {

    @Override
    public UUID messageId() {
        return envelope.messageId();
    }

    @Override
    public UUID conversationId() {
        return envelope.conversationId();
    }

    @Override
    public UUID senderId() {
        return envelope.senderId();
    }

    @Override
    public Set<UUID> recipientIds() {
        return envelope.recipientIds();
    }

    @Override
    public String json() {
        return envelope.json();
    }
}

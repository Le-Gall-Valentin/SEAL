package fr.vlegall.seal.messaging.application.port.in;

import java.util.Set;
import java.util.UUID;

/** CDC 7.3 : ce que l'orchestrateur d'un envoi lit de l'enveloppe visible, une fois contrôlée (MSG-21, MSG-25). */
public interface EnvelopeHeader {

    UUID messageId();

    UUID conversationId();

    UUID senderId();

    /** Les {@code recipientId} des encapsulations, distincts (MSG-23). */
    Set<UUID> recipientIds();

    /** L'enveloppe reçue, à stocker et relayer telle quelle. */
    String json();
}

package fr.vlegall.archfixture.conversations.infrastructure.messaging;

import fr.vlegall.archfixture.messaging.application.port.in.StoreMessageUseCase;

/** Permis : conversations, qui verrouille la conversation et alloue le serverSeq, confie le message à messaging. */
public class StoringBridge {
    boolean archive(StoreMessageUseCase messages, String envelope) {
        return messages.store(envelope, 1);
    }
}

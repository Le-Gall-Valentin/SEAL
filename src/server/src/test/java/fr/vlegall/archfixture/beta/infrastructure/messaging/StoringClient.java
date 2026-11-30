package fr.vlegall.archfixture.beta.infrastructure.messaging;

import fr.vlegall.archfixture.messaging.application.port.in.StoreMessageUseCase;

/** Contre-exemple : un autre contexte écrit un message sans le contrôle de conversations. */
public class StoringClient {
    boolean forge(StoreMessageUseCase messages) {
        return messages.store("{}", 99);
    }
}

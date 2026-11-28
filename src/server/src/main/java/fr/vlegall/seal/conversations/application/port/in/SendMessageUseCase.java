package fr.vlegall.seal.conversations.application.port.in;

import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.conversations.domain.model.OutgoingMessage;
import fr.vlegall.seal.conversations.domain.model.PostedMessage;

/**
 * MSG-20 à MSG-23, MSG-27, CNV-02, DATA-02 : envoie un message dans une conversation de {@code sender}, puis le relaie
 * à ses membres. Un refus lève une erreur de la section 14.6 et ne laisse rien (ADR 0046).
 */
public interface SendMessageUseCase {

    PostedMessage send(UserId sender, OutgoingMessage message);
}

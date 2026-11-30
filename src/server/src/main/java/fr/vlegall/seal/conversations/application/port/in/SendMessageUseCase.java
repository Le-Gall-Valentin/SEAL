package fr.vlegall.seal.conversations.application.port.in;

import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.conversations.domain.model.PostedMessage;

/**
 * MSG-20 à MSG-23, MSG-27, CNV-02, DATA-02 : envoie un message dans une conversation de {@code sender}, puis le relaie
 * à ses membres. Un refus lève une erreur de la section 14.6 et ne laisse rien (ADR 0046).
 */
public interface SendMessageUseCase {

    /** {@code envelopeJson} est lue ici même : contrôles et stockage portent sur le même texte. */
    PostedMessage send(UserId sender, String envelopeJson, long senderSeq);
}

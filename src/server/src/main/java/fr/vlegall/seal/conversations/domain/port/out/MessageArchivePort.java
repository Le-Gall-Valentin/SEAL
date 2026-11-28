package fr.vlegall.seal.conversations.domain.port.out;

import fr.vlegall.seal.conversations.domain.model.OutgoingMessage;
import fr.vlegall.seal.conversations.domain.model.PostedMessage;
import java.time.Instant;

/**
 * MSG-24, MSG-25, MSG-27 : stockage d'un message par le contexte {@code messaging}, dans la transaction de l'envoi
 * (ADR 0043, point 2). Un refus lève une erreur de la section 14.6 et annule la transaction.
 */
public interface MessageArchivePort {

    PostedMessage store(OutgoingMessage message, long serverSeq, Instant at);
}

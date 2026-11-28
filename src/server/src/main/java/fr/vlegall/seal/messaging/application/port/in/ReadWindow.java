package fr.vlegall.seal.messaging.application.port.in;

import java.util.UUID;

/** CNV-04 : ce qu'un membre voit d'une conversation : après son arrivée, et non lu après son pointeur. */
public interface ReadWindow {

    UUID conversationId();

    long joinedSeq();

    long lastReadSeq();
}

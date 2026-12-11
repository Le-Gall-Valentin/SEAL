package fr.vlegall.seal.messaging.application.port.in;

import java.util.UUID;

/**
 * CNV-04, CNV-07 : ce qu'un membre voit d'une conversation : après son arrivée et jusqu'à son départ
 * ({@code ceilingSeq}, {@link Long#MAX_VALUE} s'il est actif), et non lu après son pointeur.
 */
public interface ReadWindow {

    UUID conversationId();

    long joinedSeq();

    long lastReadSeq();

    long ceilingSeq();
}

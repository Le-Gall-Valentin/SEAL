package fr.vlegall.seal.messaging.application.port.in;

import java.time.Instant;
import java.util.Optional;

/** FRD-10 : date du dernier message d'une conversation, et nombre de messages reçus depuis une date. */
public interface InteractionCount {

    Optional<Instant> last();

    int count();
}

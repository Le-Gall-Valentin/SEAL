package fr.vlegall.seal.conversations.application.port.in;

import java.time.Instant;
import java.util.Optional;

/** FRD-10 : date du dernier message de la conversation directe, et messages échangés sur 30 jours. */
public interface DirectInteraction {

    Optional<Instant> last();

    int count30d();
}

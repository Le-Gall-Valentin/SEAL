package fr.vlegall.seal.authentication.domain.port.out;

import fr.vlegall.seal.authentication.domain.model.SecurityEventEntry;
import fr.vlegall.seal.common.Page;
import fr.vlegall.seal.common.UserId;
import java.util.Optional;
import java.util.UUID;

/** ACC-08, ADR 0058 : lecture du journal de sécurité d'un compte, du plus récent au plus ancien. */
public interface SecurityEventReader {

    /** Les événements montrés du compte, antérieurs au curseur {@code before} s'il est donné. */
    Page<SecurityEventEntry> page(UserId user, Optional<UUID> before, int limit);
}

package fr.vlegall.seal.authentication.application.port.in;

import fr.vlegall.seal.authentication.domain.model.SecurityEventEntry;
import fr.vlegall.seal.common.Page;
import fr.vlegall.seal.common.UserId;
import java.util.Optional;
import java.util.UUID;

/** ACC-08, ADR 0058 : le journal de sécurité du compte de la session (SEC-03). */
public interface SecurityEventsQuery {

    Page<SecurityEventEntry> list(UserId user, Optional<UUID> before, int limit);
}

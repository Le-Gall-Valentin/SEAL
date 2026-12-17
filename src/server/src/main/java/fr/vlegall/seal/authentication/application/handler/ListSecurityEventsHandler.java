package fr.vlegall.seal.authentication.application.handler;

import fr.vlegall.seal.authentication.application.port.in.SecurityEventsQuery;
import fr.vlegall.seal.authentication.domain.model.SecurityEventEntry;
import fr.vlegall.seal.authentication.domain.port.out.SecurityEventReader;
import fr.vlegall.seal.common.ApplicationService;
import fr.vlegall.seal.common.Page;
import fr.vlegall.seal.common.UserId;
import java.util.Optional;
import java.util.UUID;
import org.springframework.transaction.annotation.Transactional;

/** ACC-08, ADR 0058 : le compte ne lit que son propre journal ; le curseur ne fait que borner cette lecture. */
@ApplicationService
public class ListSecurityEventsHandler implements SecurityEventsQuery {

    private final SecurityEventReader reader;

    public ListSecurityEventsHandler(SecurityEventReader reader) {
        this.reader = reader;
    }

    @Override
    @Transactional(readOnly = true)
    public Page<SecurityEventEntry> list(UserId user, Optional<UUID> before, int limit) {
        return reader.page(user, before, limit);
    }
}

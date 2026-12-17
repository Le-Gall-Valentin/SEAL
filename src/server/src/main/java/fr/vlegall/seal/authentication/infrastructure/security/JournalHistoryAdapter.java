package fr.vlegall.seal.authentication.infrastructure.security;

import fr.vlegall.seal.authentication.domain.model.SecurityEventEntry;
import fr.vlegall.seal.authentication.domain.port.out.SecurityEventReader;
import fr.vlegall.seal.common.Page;
import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.security.journal.SecurityEventHistory;
import java.util.Optional;
import java.util.UUID;
import org.springframework.stereotype.Component;

/** ACC-08, ADR 0058 : le journal de sécurité transverse, lu pour le contexte authentication. */
@Component
class JournalHistoryAdapter implements SecurityEventReader {

    private final SecurityEventHistory history;

    JournalHistoryAdapter(SecurityEventHistory history) {
        this.history = history;
    }

    @Override
    public Page<SecurityEventEntry> page(UserId user, Optional<UUID> before, int limit) {
        Page<SecurityEventHistory.Shown> page = history.page(user, before, limit);
        return new Page<>(
                page.items().stream()
                        .map(shown -> new SecurityEventEntry(
                                shown.id(),
                                shown.type(),
                                shown.occurredAt(),
                                shown.ipPrefix(),
                                shown.browser(),
                                shown.os(),
                                shown.detail()))
                        .toList(),
                page.next());
    }
}

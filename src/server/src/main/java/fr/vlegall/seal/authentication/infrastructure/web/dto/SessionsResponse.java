package fr.vlegall.seal.authentication.infrastructure.web.dto;

import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * Corps de {@code GET /api/v1/account/sessions} (AUTH-54, ADR 0055) : une entrée par lignée, jamais l'identifiant du
 * cookie ; dates en ISO 8601 UTC ; navigateur, système ou IP {@code null} quand rien n'est reconnu.
 */
public record SessionsResponse(List<Item> items) {

    public SessionsResponse {
        items = List.copyOf(items);
    }

    public record Item(
            UUID id,
            boolean current,
            Instant createdAt,
            Instant lastActiveAt,
            @Nullable String browser,
            @Nullable String os,
            @Nullable String ip) {}
}

package fr.vlegall.seal.conversations.infrastructure.web.dto;

import fr.vlegall.seal.conversations.domain.model.GroupName;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

/** Corps de {@code PATCH /api/v1/conversations/{id}} (GRP-03) : le nouveau nom, vérifié par le domaine, et l'opération
 * RENAME signée (GRP-10, ADR 0051). */
public record RenameBody(
        @NotNull @Size(min = 1, max = GroupName.RAW_MAX_LENGTH)
        String name,

        @NotNull @Valid GroupOpBody op) {}

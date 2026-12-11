package fr.vlegall.seal.friends.infrastructure.web.dto;

import jakarta.validation.constraints.NotNull;
import java.util.UUID;

/** Corps de {@code POST /api/v1/account/blocks} (FRD-12, ADR 0056). */
public record BlockBody(@NotNull UUID userId) {}

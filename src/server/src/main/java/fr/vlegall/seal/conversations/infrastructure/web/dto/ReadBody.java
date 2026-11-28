package fr.vlegall.seal.conversations.infrastructure.web.dto;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.PositiveOrZero;

/** CNV-08 en P0 (ADR 0043, point 8) : le pointeur de lecture, un {@code serverSeq} de la conversation. */
public record ReadBody(@NotNull @PositiveOrZero Long upToServerSeq) {}

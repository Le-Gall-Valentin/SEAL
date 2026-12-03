package fr.vlegall.seal.conversations.infrastructure.web.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;

/** Corps de {@code DELETE /{id}/members/{userId}} et de {@code POST /{id}/leave} (GRP-03, ADR 0051) : l'opération seule. */
public record SignedOpBody(@NotNull @Valid GroupOpBody op) {}

package fr.vlegall.seal.identity.infrastructure.web.dto;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

/** Corps de {@code DELETE /api/v1/account} (ACC-07, ADR 0055) : l'identifiant ressaisi. */
public record DeleteAccountRequest(@NotNull @Size(max = 64) String username) {}

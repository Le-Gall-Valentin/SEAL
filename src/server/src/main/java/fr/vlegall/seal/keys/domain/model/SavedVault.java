package fr.vlegall.seal.keys.domain.model;

import java.time.Instant;
import java.util.Objects;

/** Coffre enregistré (KEY-33) et date de sa clé de récupération (KEY-35, ADR 0054 décision 3). */
public record SavedVault(Vault vault, Instant recoveryKeyCreatedAt) {

    public SavedVault {
        Objects.requireNonNull(vault, "vault");
        Objects.requireNonNull(recoveryKeyCreatedAt, "recoveryKeyCreatedAt");
    }
}

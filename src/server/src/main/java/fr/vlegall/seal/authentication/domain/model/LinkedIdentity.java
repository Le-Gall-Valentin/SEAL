package fr.vlegall.seal.authentication.domain.model;

import java.time.Instant;
import java.util.Objects;
import org.jspecify.annotations.Nullable;

/**
 * ACC-04, ADR 0055 : fournisseur lié au compte, avec le dernier courriel vu chez lui ({@code null} s'il n'en a rendu
 * aucun) et la date de la liaison.
 */
public record LinkedIdentity(
        OAuthProvider provider, @Nullable String email, Instant linkedAt) {

    public LinkedIdentity {
        Objects.requireNonNull(provider, "provider");
        Objects.requireNonNull(linkedAt, "linkedAt");
    }
}

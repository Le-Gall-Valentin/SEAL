package fr.vlegall.seal.authentication.domain.model;

import java.util.Objects;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * AUTH-16, ADR 0055 (décision 14) : la session courante, que la révocation des autres garde : son identifiant, et sa
 * lignée, qui la reconnaît encore si une requête concurrente l'a renommée entre-temps.
 */
public record KeptSession(String id, @Nullable UUID lineage) {

    public KeptSession {
        Objects.requireNonNull(id, "id");
    }
}

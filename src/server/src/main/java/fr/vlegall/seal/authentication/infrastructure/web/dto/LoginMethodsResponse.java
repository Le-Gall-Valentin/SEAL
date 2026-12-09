package fr.vlegall.seal.authentication.infrastructure.web.dto;

import fr.vlegall.seal.authentication.domain.model.LinkedIdentity;
import fr.vlegall.seal.authentication.domain.model.LoginMethods;
import java.time.Instant;
import java.util.List;
import org.jspecify.annotations.Nullable;

/**
 * ADR 0035, point 2 : réponse de {@code GET /api/v1/account/identities}. ACC-04, ADR 0055 : chaque fournisseur porte
 * le dernier courriel vu chez lui ({@code null} s'il n'en a rendu aucun) et sa date de liaison, en ISO 8601 UTC.
 */
public record LoginMethodsResponse(boolean passwordSet, List<LinkedProvider> providers) {

    public LoginMethodsResponse {
        providers = List.copyOf(providers);
    }

    /** Un fournisseur lié, par son {@code registrationId} (AUTH-35). */
    public record LinkedProvider(String provider, @Nullable String email, Instant linkedAt) {

        static LinkedProvider of(LinkedIdentity identity) {
            return new LinkedProvider(identity.provider().registrationId(), identity.email(), identity.linkedAt());
        }
    }

    public static LoginMethodsResponse of(LoginMethods methods) {
        return new LoginMethodsResponse(
                methods.passwordSet(),
                methods.identities().stream().map(LinkedProvider::of).toList());
    }
}

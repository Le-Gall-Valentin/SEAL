package fr.vlegall.seal.authentication.infrastructure.web.dto;

import jakarta.validation.constraints.AssertTrue;
import jakarta.validation.constraints.Size;
import org.jspecify.annotations.Nullable;

/**
 * Corps de {@code POST /api/v1/auth/reauth} (AUTH-55, ADR 0034, ADR 0055) : le mot de passe, ou un code TOTP, jamais les
 * deux. {@link #toString()} ne révèle ni l'un ni l'autre.
 */
public record ReauthRequest(
        @Nullable @Size(max = 512) String password,
        @Nullable @Size(max = 64) String code) {

    /** Exactement un facteur. */
    @AssertTrue
    public boolean isOneFactor() {
        return (password == null) != (code == null);
    }

    @Override
    public String toString() {
        return "ReauthRequest[password=***, code=***]";
    }
}

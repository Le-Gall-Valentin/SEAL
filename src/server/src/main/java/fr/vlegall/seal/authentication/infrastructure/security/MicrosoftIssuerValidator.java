package fr.vlegall.seal.authentication.infrastructure.security;

import java.util.UUID;
import org.springframework.security.oauth2.core.OAuth2Error;
import org.springframework.security.oauth2.core.OAuth2TokenValidator;
import org.springframework.security.oauth2.core.OAuth2TokenValidatorResult;
import org.springframework.security.oauth2.jwt.Jwt;

/**
 * AUTH-34 : émetteur d'un jeton d'identité Microsoft multi-locataire. Le point d'accès {@code common} sert tous les
 * locataires : l'émetteur varie, et vaut exactement {@code https://login.microsoftonline.com/{tid}/v2.0}, avec
 * {@code tid} le locataire déclaré par le jeton, au format UUID. La signature, l'audience et les dates restent jugées
 * par les validateurs de Spring.
 */
final class MicrosoftIssuerValidator implements OAuth2TokenValidator<Jwt> {

    private static final String PREFIX = "https://login.microsoftonline.com/";
    private static final String SUFFIX = "/v2.0";
    private static final OAuth2TokenValidatorResult INVALID = OAuth2TokenValidatorResult.failure(
            new OAuth2Error("invalid_token", "émetteur Microsoft invalide (AUTH-34)", null));

    @Override
    public OAuth2TokenValidatorResult validate(Jwt token) {
        String tenant = token.getClaimAsString("tid");
        if (tenant == null || !isCanonicalUuid(tenant)) {
            return INVALID;
        }
        Object issuer = token.getClaims().get("iss");
        String issued = issuer == null ? null : issuer.toString();
        return (PREFIX + tenant + SUFFIX).equals(issued) ? OAuth2TokenValidatorResult.success() : INVALID;
    }

    /** UUID sous sa forme canonique, en minuscules : {@link UUID#fromString} accepte aussi d'autres formes. */
    static boolean isCanonicalUuid(String value) {
        try {
            return UUID.fromString(value).toString().equals(value);
        } catch (IllegalArgumentException e) {
            return false;
        }
    }
}

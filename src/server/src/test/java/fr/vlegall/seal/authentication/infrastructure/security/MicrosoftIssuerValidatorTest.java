package fr.vlegall.seal.authentication.infrastructure.security;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Instant;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.security.oauth2.jwt.Jwt;

@DisplayName("AUTH-34 : émetteur Microsoft multi-locataire")
class MicrosoftIssuerValidatorTest {

    private static final String TENANT = "9188040d-6c67-4c5b-b112-36a304b66dad";
    private static final String OTHER = "72f988bf-86f1-41af-91ab-2d7cd011db47";

    private final MicrosoftIssuerValidator validator = new MicrosoftIssuerValidator();

    private static Jwt token(String issuer, String tenant) {
        Jwt.Builder builder = Jwt.withTokenValue("jeton")
                .header("alg", "RS256")
                .issuedAt(Instant.parse("2026-12-08T12:00:00Z"))
                .expiresAt(Instant.parse("2026-12-08T13:00:00Z"))
                .claim("iss", issuer);
        if (tenant != null) {
            builder.claim("tid", tenant);
        }
        return builder.build();
    }

    @Test
    @DisplayName("AUTH-34 : l'émetteur de chaque locataire est accepté s'il nomme le tid du jeton")
    void auth34EveryTenantIsAccepted() {
        assertThat(validator
                        .validate(token("https://login.microsoftonline.com/" + TENANT + "/v2.0", TENANT))
                        .hasErrors())
                .isFalse();
        assertThat(validator
                        .validate(token("https://login.microsoftonline.com/" + OTHER + "/v2.0", OTHER))
                        .hasErrors())
                .isFalse();
    }

    @Test
    @DisplayName("AUTH-34 : un iss d'un autre tid, d'un autre hôte, ou sans tid, est refusé")
    void auth34MismatchedIssuerIsRefused() {
        assertThat(validator
                        .validate(token("https://login.microsoftonline.com/" + OTHER + "/v2.0", TENANT))
                        .hasErrors())
                .isTrue();
        assertThat(validator
                        .validate(token("https://login.example.com/" + TENANT + "/v2.0", TENANT))
                        .hasErrors())
                .isTrue();
        assertThat(validator
                        .validate(token("https://login.microsoftonline.com/" + TENANT + "/v2.0", null))
                        .hasErrors())
                .isTrue();
        assertThat(validator
                        .validate(token("https://login.microsoftonline.com/common/v2.0", "common"))
                        .hasErrors())
                .isTrue();
        assertThat(validator
                        .validate(token("https://login.microsoftonline.com/" + TENANT + "/v2.0/", TENANT))
                        .hasErrors())
                .isTrue();
    }
}

package fr.vlegall.seal.security.journal;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.Map;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class SecurityEventHistoryTest {

    @Test
    @DisplayName(
            "ACC-08, ADR 0058 (décision 2) : ni la rotation des sous-clés, ni les amitiés, ni la suppression du compte")
    void acc08HidesSubkeyRotationAndFriendships() {
        assertThat(SecurityEventHistory.SHOWN)
                .doesNotContain(
                        SecurityEventType.SUBKEY_PUBLISHED,
                        SecurityEventType.FRIEND_REQUEST_SENT,
                        SecurityEventType.FRIEND_REQUEST_ACCEPTED,
                        SecurityEventType.FRIEND_REMOVED,
                        SecurityEventType.ACCOUNT_DELETED)
                .hasSize(SecurityEventType.values().length - 5);
    }

    @Test
    @DisplayName("ACC-08, ADR 0058 (décision 3) : une seule valeur de détail, par liste blanche")
    void acc08DetailComesFromAWhitelist() {
        Map<String, String> oauth =
                Map.of("method", "oauth", "provider", "github", "cause", "zz", "correlationId", "c");
        assertThat(SecurityEventHistory.detail(SecurityEventType.LOGIN_FAILED, oauth))
                .isEqualTo("github");
        assertThat(SecurityEventHistory.detail(SecurityEventType.LOGIN_FAILED, Map.of("method", "totp")))
                .isEqualTo("totp");
        // 14.2 : la méthode ne sort que pour une connexion échouée ; une connexion réussie ne rend que son fournisseur.
        assertThat(SecurityEventHistory.detail(SecurityEventType.LOGIN_SUCCEEDED, Map.of()))
                .isNull();
        assertThat(SecurityEventHistory.detail(SecurityEventType.LOGIN_SUCCEEDED, Map.of("method", "password")))
                .isNull();
        assertThat(SecurityEventHistory.detail(
                        SecurityEventType.LOGIN_SUCCEEDED, Map.of("method", "oauth", "provider", "google")))
                .isEqualTo("google");
        assertThat(SecurityEventHistory.detail(SecurityEventType.OAUTH_UNLINKED, Map.of("provider", "google")))
                .isEqualTo("google");
        assertThat(SecurityEventHistory.detail(SecurityEventType.SESSION_REVOKED, Map.of("sessions", "3")))
                .isEqualTo("3");
        assertThat(SecurityEventHistory.detail(
                        SecurityEventType.IDENTITY_KEY_RESET, Map.of("serial", "s", "correlationId", "c")))
                .isNull();
        assertThat(SecurityEventHistory.detail(SecurityEventType.RATE_LIMIT_EXCEEDED, Map.of("limit", "LOGIN")))
                .isNull();
    }

    @Test
    @DisplayName(
            "ACC-08, API-03, ADR 0058 (décision 10) : la spécification OpenAPI énumère exactement les types montrés")
    void acc08OpenApiEnumeratesTheShownTypes() throws NoSuchFieldException {
        io.swagger.v3.oas.annotations.media.Schema schema =
                fr.vlegall.seal.authentication.infrastructure.web.SecurityEventsController.SecurityEventView.class
                        .getDeclaredField("type")
                        .getAnnotation(io.swagger.v3.oas.annotations.media.Schema.class);

        assertThat(schema).as("@Schema(allowableValues) sur type").isNotNull();
        assertThat(schema.allowableValues())
                .containsExactlyInAnyOrderElementsOf(
                        SecurityEventHistory.SHOWN.stream().map(Enum::name).toList());
    }
}

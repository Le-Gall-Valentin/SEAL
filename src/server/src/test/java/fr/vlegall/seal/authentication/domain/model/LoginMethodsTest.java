package fr.vlegall.seal.authentication.domain.model;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.Instant;
import java.util.List;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/** ADR 0035, point 2 : méthodes de connexion d'un compte. */
@DisplayName("AUTH-55, ADR 0035 : méthodes de connexion")
class LoginMethodsTest {

    @Test
    @DisplayName("AUTH-55, ADR 0035 : les fournisseurs sont rangés dans l'ordre des boutons de la maquette")
    void auth55ProvidersInButtonOrder() {
        LoginMethods methods =
                new LoginMethods(true, identities(OAuthProvider.GITHUB, OAuthProvider.MICROSOFT, OAuthProvider.GOOGLE));

        assertThat(methods.providers())
                .containsExactly(OAuthProvider.MICROSOFT, OAuthProvider.GOOGLE, OAuthProvider.GITHUB);
    }

    @Test
    @DisplayName("ACC-04 : un fournisseur répété est refusé, un compte n'a qu'une liaison par fournisseur")
    void acc04RepeatedProviderIsRefused() {
        assertThatThrownBy(() -> new LoginMethods(false, identities(OAuthProvider.GOOGLE, OAuthProvider.GOOGLE)))
                .isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    @DisplayName("ACC-04 : les méthodes de connexion comptent le mot de passe et chaque fournisseur")
    void acc04CountsEveryLoginMethod() {
        assertThat(new LoginMethods(true, identities(OAuthProvider.GOOGLE)).count())
                .isEqualTo(2);
        assertThat(new LoginMethods(false, identities(OAuthProvider.GOOGLE)).count())
                .isEqualTo(1);
    }

    private static List<LinkedIdentity> identities(OAuthProvider... providers) {
        return java.util.Arrays.stream(providers)
                .map(provider -> new LinkedIdentity(provider, null, Instant.parse("2026-11-20T12:00:00Z")))
                .toList();
    }
}

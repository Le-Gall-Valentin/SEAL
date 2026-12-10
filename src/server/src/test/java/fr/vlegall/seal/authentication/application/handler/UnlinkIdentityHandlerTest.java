package fr.vlegall.seal.authentication.application.handler;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import fr.vlegall.seal.authentication.domain.model.OAuthProvider;
import fr.vlegall.seal.authentication.domain.model.Unlinking;
import fr.vlegall.seal.authentication.domain.port.out.OAuthLinkEventPort;
import fr.vlegall.seal.common.ErrorCode;
import fr.vlegall.seal.common.SealException;
import fr.vlegall.seal.common.UserId;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/** ACC-04, AUTH-55, ADR 0055 : le retrait d'un fournisseur, sans jamais retirer la dernière méthode de connexion. */
class UnlinkIdentityHandlerTest {

    private final List<String> events = new ArrayList<>();
    private final InMemoryOAuthIdentities identities = new InMemoryOAuthIdentities();
    private final InMemoryCredentials credentials = new InMemoryCredentials();
    private final UserId user = new UserId(UUID.randomUUID());
    private boolean sudoOpen = true;

    private final UnlinkIdentityHandler handler = new UnlinkIdentityHandler(
            () -> {
                if (!sudoOpen) {
                    throw new SealException(ErrorCode.REAUTH_REQUIRED);
                }
            },
            identities,
            credentials,
            new OAuthLinkEventPort() {
                @Override
                public void oauthLinked(UserId linked, OAuthProvider provider) {
                    events.add("OAUTH_LINKED:" + provider);
                }

                @Override
                public void oauthUnlinked(UserId unlinked, OAuthProvider provider) {
                    events.add("OAUTH_UNLINKED:" + provider);
                }
            });

    @Test
    @DisplayName("AUTH-55 : hors du mode sudo, le retrait est refusé et la liaison reste")
    void auth55OutsideSudoIsRefused() {
        identities.put(OAuthProvider.GOOGLE, "sujet-google", user);
        credentials.save(user, "hash");
        sudoOpen = false;

        assertThatThrownBy(() -> handler.unlink(user, "google"))
                .isInstanceOfSatisfying(
                        SealException.class, e -> assertThat(e.code()).isEqualTo(ErrorCode.REAUTH_REQUIRED));
        assertThat(identities.linkedProviders(user)).containsExactly(OAuthProvider.GOOGLE);
    }

    @Test
    @DisplayName("ACC-04 : un fournisseur inconnu, ou lié à un autre compte seulement, est NotLinked")
    void acc04NotLinked() {
        UserId other = new UserId(UUID.randomUUID());
        identities.put(OAuthProvider.GITHUB, "sujet-github", other);

        assertThat(handler.unlink(user, "facebook")).isEqualTo(new Unlinking.NotLinked());
        assertThat(handler.unlink(user, "github")).isEqualTo(new Unlinking.NotLinked());
        assertThat(identities.linkedProviders(other)).containsExactly(OAuthProvider.GITHUB);
        assertThat(events).isEmpty();
    }

    @Test
    @DisplayName("ACC-04 : sans mot de passe, le dernier fournisseur lié ne se retire pas")
    void acc04LastLoginMethodIsKept() {
        identities.put(OAuthProvider.GOOGLE, "sujet-google", user);

        assertThat(handler.unlink(user, "google")).isEqualTo(new Unlinking.LastLoginMethod());
        assertThat(identities.linkedProviders(user)).containsExactly(OAuthProvider.GOOGLE);
        assertThat(events).isEmpty();
    }

    @Test
    @DisplayName("ACC-04, SEC-20 : sans mot de passe, un fournisseur sur deux se retire, et le retrait est journalisé")
    void acc04OneOfTwoProvidersWithoutPassword() {
        identities.put(OAuthProvider.GOOGLE, "sujet-google", user);
        identities.put(OAuthProvider.GITHUB, "sujet-github", user);

        assertThat(handler.unlink(user, "github")).isEqualTo(new Unlinking.Unlinked());
        assertThat(identities.linkedProviders(user)).containsExactly(OAuthProvider.GOOGLE);
        assertThat(events).containsExactly("OAUTH_UNLINKED:GITHUB");
    }

    @Test
    @DisplayName("ACC-04 : avec un mot de passe, le dernier fournisseur se retire")
    void acc04LastProviderWithPassword() {
        identities.put(OAuthProvider.GOOGLE, "sujet-google", user);
        credentials.save(user, "hash");

        assertThat(handler.unlink(user, "google")).isEqualTo(new Unlinking.Unlinked());
        assertThat(identities.linkedProviders(user)).isEmpty();
        assertThat(events).containsExactly("OAUTH_UNLINKED:GOOGLE");
    }
}

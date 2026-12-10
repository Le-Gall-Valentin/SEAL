package fr.vlegall.seal.authentication.application.handler;

import static org.assertj.core.api.Assertions.assertThat;

import fr.vlegall.seal.authentication.domain.model.AccountContact;
import fr.vlegall.seal.authentication.domain.model.OAuthProvider;
import fr.vlegall.seal.authentication.domain.model.ResetToken;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/** ACC-07, ADR 0055 : la suppression du compte efface son mot de passe, ses liaisons et ses liens de réinitialisation. */
class AuthenticationErasureHandlerTest {

    private final PasswordFixture fixture = new PasswordFixture();
    private final InMemoryOAuthIdentities identities = new InMemoryOAuthIdentities();
    private final AuthenticationErasureHandler handler =
            new AuthenticationErasureHandler(fixture.credentials, identities, fixture.tokens);

    @Test
    @DisplayName(
            "ACC-07 : mot de passe, liaisons OAuth et liens du compte sont effacés ; ceux d'un autre compte restent")
    void acc07WipesTheCredentialsOfTheAccountOnly() {
        AccountContact contact = fixture.active("valentin", true);
        AccountContact other = fixture.active("amie", true);
        identities.put(OAuthProvider.GOOGLE, "sujet-valentin", contact.user());
        identities.put(OAuthProvider.GOOGLE, "sujet-amie", other.user());
        ResetToken link = fixture.issue(contact.user());
        ResetToken otherLink = fixture.issue(other.user());

        handler.wipe(contact.user());

        assertThat(fixture.credentials.hasPassword(contact.user())).isFalse();
        assertThat(identities.linkedProviders(contact.user())).isEmpty();
        assertThat(fixture.tokens.findLive(link.hash(), fixture.clock.instant()))
                .isEmpty();
        assertThat(fixture.credentials.hasPassword(other.user())).isTrue();
        assertThat(identities.linkedProviders(other.user())).containsExactly(OAuthProvider.GOOGLE);
        assertThat(fixture.tokens.findLive(otherLink.hash(), fixture.clock.instant()))
                .isPresent();
    }
}

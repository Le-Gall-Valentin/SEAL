package fr.vlegall.seal.authentication.application.handler;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import fr.vlegall.seal.authentication.domain.model.ExternalIdentity;
import fr.vlegall.seal.authentication.domain.model.IdentityLink;
import fr.vlegall.seal.authentication.domain.model.LinkStart;
import fr.vlegall.seal.authentication.domain.model.OAuthProvider;
import fr.vlegall.seal.authentication.domain.port.out.OAuthAccountLookupPort;
import fr.vlegall.seal.authentication.domain.port.out.OAuthLinkEventPort;
import fr.vlegall.seal.common.AccountLoginState;
import fr.vlegall.seal.common.ErrorCode;
import fr.vlegall.seal.common.SealException;
import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.support.MutableClock;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/** ACC-04, AUTH-31, AUTH-55, ADR 0055 : la liaison d'un fournisseur au compte, branches de refus d'abord. */
class LinkIdentityHandlerTest {

    private static final Instant NOW = Instant.parse("2026-12-10T12:00:00Z");

    private final Map<UserId, AccountLoginState> states = new HashMap<>();
    private final List<String> events = new ArrayList<>();
    private final InMemoryOAuthIdentities identities = new InMemoryOAuthIdentities();
    private boolean sudoOpen = true;

    private final OAuthAccountLookupPort accounts = new OAuthAccountLookupPort() {
        @Override
        public AccountLoginState state(UserId user) {
            return states.getOrDefault(user, AccountLoginState.UNUSABLE);
        }

        @Override
        public boolean activeAccountOwns(String email) {
            throw new UnsupportedOperationException(
                    "la liaison ne cherche jamais un compte par son courriel (AUTH-31)");
        }
    };

    private final OAuthLinkEventPort journal = new OAuthLinkEventPort() {
        @Override
        public void oauthLinked(UserId user, OAuthProvider provider) {
            events.add("OAUTH_LINKED:" + provider);
        }

        @Override
        public void oauthUnlinked(UserId user, OAuthProvider provider) {
            events.add("OAUTH_UNLINKED:" + provider);
        }
    };

    private final LinkIdentityHandler handler = new LinkIdentityHandler(
            () -> {
                if (!sudoOpen) {
                    throw new SealException(ErrorCode.REAUTH_REQUIRED);
                }
            },
            () -> List.of(OAuthProvider.GOOGLE, OAuthProvider.GITHUB),
            identities,
            accounts,
            journal,
            MutableClock.fixedAt(NOW));

    private UserId account(AccountLoginState state) {
        UserId user = new UserId(UUID.randomUUID());
        states.put(user, state);
        return user;
    }

    private static ExternalIdentity identity(OAuthProvider provider, String subject) {
        return ExternalIdentity.of(provider, subject, "quelquun@exemple.ca", true, "Nom");
    }

    @Test
    @DisplayName("AUTH-55 : hors du mode sudo, le départ de la liaison est refusé")
    void auth55BeginOutsideSudoIsRefused() {
        UserId user = account(AccountLoginState.ACTIVE);
        sudoOpen = false;

        assertThatThrownBy(() -> handler.begin(user, "google"))
                .isInstanceOfSatisfying(
                        SealException.class, e -> assertThat(e.code()).isEqualTo(ErrorCode.REAUTH_REQUIRED));
    }

    @Test
    @DisplayName("ACC-04 : un fournisseur inconnu ou non configuré est refusé au départ")
    void acc04UnknownOrUnconfiguredProvider() {
        UserId user = account(AccountLoginState.ACTIVE);

        assertThat(handler.begin(user, "facebook")).isEqualTo(new LinkStart.UnknownProvider());
        assertThat(handler.begin(user, "microsoft")).isEqualTo(new LinkStart.UnknownProvider());
    }

    @Test
    @DisplayName("ACC-04 : un fournisseur déjà lié au compte n'est pas relancé ; un autre est prêt")
    void acc04AlreadyLinkedProvider() {
        UserId user = account(AccountLoginState.ACTIVE);
        identities.put(OAuthProvider.GOOGLE, "sujet-google", user);

        assertThat(handler.begin(user, "google")).isEqualTo(new LinkStart.AlreadyLinked());
        assertThat(handler.begin(user, "github")).isEqualTo(new LinkStart.Ready(OAuthProvider.GITHUB));
    }

    @Test
    @DisplayName("ACC-04 : un compte qui n'est plus actif au retour ne lie rien")
    void acc04InactiveAccountIsRejected() {
        UserId user = account(AccountLoginState.UNUSABLE);

        assertThat(handler.link(user, identity(OAuthProvider.GOOGLE, "sujet-google")))
                .isEqualTo(new IdentityLink.Rejected());
        assertThat(identities.linkedProviders(user)).isEmpty();
        assertThat(events).isEmpty();
    }

    @Test
    @DisplayName("ACC-04, ADR 0055 (point 5) : une identité déjà liée à un autre compte n'est pas reprise")
    void acc04IdentityOfAnotherAccountIsNotTaken() {
        UserId owner = account(AccountLoginState.ACTIVE);
        UserId user = account(AccountLoginState.ACTIVE);
        identities.put(OAuthProvider.GOOGLE, "sujet-google", owner);

        assertThat(handler.link(user, identity(OAuthProvider.GOOGLE, "sujet-google")))
                .isEqualTo(new IdentityLink.AlreadyLinked());
        assertThat(identities.findUser(OAuthProvider.GOOGLE, "sujet-google")).contains(owner);
        assertThat(events).isEmpty();
    }

    @Test
    @DisplayName("ACC-04, AUTH-31, SEC-20 : l'identité est liée par son sujet, à la date de l'horloge, et journalisée")
    void acc04LinksBySubjectAndJournals() {
        UserId user = account(AccountLoginState.ACTIVE);
        List<String> links = new ArrayList<>();
        identities.onLink(links::add);

        assertThat(handler.link(user, identity(OAuthProvider.GITHUB, "sujet-github")))
                .isEqualTo(new IdentityLink.Linked());
        assertThat(links).containsExactly("liaison:" + user.value() + ":sujet-github:" + NOW);
        assertThat(events).containsExactly("OAUTH_LINKED:GITHUB");
    }
}

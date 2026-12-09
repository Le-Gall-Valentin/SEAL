package fr.vlegall.seal.authentication.application.handler;

import fr.vlegall.seal.authentication.application.port.in.LinkIdentityUseCase;
import fr.vlegall.seal.authentication.domain.model.ExternalIdentity;
import fr.vlegall.seal.authentication.domain.model.IdentityLink;
import fr.vlegall.seal.authentication.domain.model.LinkStart;
import fr.vlegall.seal.authentication.domain.model.OAuthException;
import fr.vlegall.seal.authentication.domain.model.OAuthProvider;
import fr.vlegall.seal.authentication.domain.port.out.ConfiguredProviders;
import fr.vlegall.seal.authentication.domain.port.out.OAuthAccountLookupPort;
import fr.vlegall.seal.authentication.domain.port.out.OAuthIdentityRepository;
import fr.vlegall.seal.authentication.domain.port.out.OAuthLinkEventPort;
import fr.vlegall.seal.authentication.domain.port.out.SudoModePort;
import fr.vlegall.seal.common.AccountLoginState;
import fr.vlegall.seal.common.ApplicationService;
import fr.vlegall.seal.common.UserId;
import java.time.Clock;
import java.util.Optional;
import org.springframework.transaction.annotation.Transactional;

/**
 * ACC-04, ADR 0055. Le départ exige le mode sudo (AUTH-55) et un fournisseur configuré, pas encore lié au compte. Le
 * retour lie l'identité par son sujet (AUTH-31), jamais par son courriel ; une identité déjà liée ailleurs n'est pas
 * reprise (point de vigilance 5).
 */
@ApplicationService
public class LinkIdentityHandler implements LinkIdentityUseCase {

    private final SudoModePort sudo;
    private final ConfiguredProviders configured;
    private final OAuthIdentityRepository identities;
    private final OAuthAccountLookupPort accounts;
    private final OAuthLinkEventPort journal;
    private final Clock clock;

    public LinkIdentityHandler(
            SudoModePort sudo,
            ConfiguredProviders configured,
            OAuthIdentityRepository identities,
            OAuthAccountLookupPort accounts,
            OAuthLinkEventPort journal,
            Clock clock) {
        this.sudo = sudo;
        this.configured = configured;
        this.identities = identities;
        this.accounts = accounts;
        this.journal = journal;
        this.clock = clock;
    }

    @Override
    @Transactional(readOnly = true)
    public LinkStart begin(UserId user, String registrationId) {
        sudo.require();
        Optional<OAuthProvider> provider =
                OAuthProvider.fromRegistrationId(registrationId).filter(configured.configured()::contains);
        if (provider.isEmpty()) {
            return new LinkStart.UnknownProvider();
        }
        if (identities.isLinked(user, provider.get())) {
            return new LinkStart.AlreadyLinked();
        }
        return new LinkStart.Ready(provider.get());
    }

    /** SEC-20 : {@code OAUTH_LINKED} dans la transaction de la liaison. */
    @Override
    @Transactional
    public IdentityLink link(UserId user, ExternalIdentity identity) {
        if (accounts.state(user) != AccountLoginState.ACTIVE) {
            return new IdentityLink.Rejected();
        }
        try {
            identities.link(user, identity, clock.instant());
        } catch (OAuthException.AlreadyLinked e) {
            return new IdentityLink.AlreadyLinked();
        }
        journal.oauthLinked(user, identity.provider());
        return new IdentityLink.Linked();
    }
}

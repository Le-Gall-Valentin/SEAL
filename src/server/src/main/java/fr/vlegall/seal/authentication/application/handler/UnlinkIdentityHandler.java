package fr.vlegall.seal.authentication.application.handler;

import fr.vlegall.seal.authentication.application.port.in.UnlinkIdentityUseCase;
import fr.vlegall.seal.authentication.domain.model.OAuthProvider;
import fr.vlegall.seal.authentication.domain.model.Unlinking;
import fr.vlegall.seal.authentication.domain.port.out.CredentialRepository;
import fr.vlegall.seal.authentication.domain.port.out.OAuthIdentityRepository;
import fr.vlegall.seal.authentication.domain.port.out.OAuthLinkEventPort;
import fr.vlegall.seal.authentication.domain.port.out.SudoModePort;
import fr.vlegall.seal.common.ApplicationService;
import fr.vlegall.seal.common.UserId;
import java.util.List;
import java.util.Optional;
import org.springframework.transaction.annotation.Transactional;

@ApplicationService
public class UnlinkIdentityHandler implements UnlinkIdentityUseCase {

    private final SudoModePort sudo;
    private final OAuthIdentityRepository identities;
    private final CredentialRepository credentials;
    private final OAuthLinkEventPort journal;

    public UnlinkIdentityHandler(
            SudoModePort sudo,
            OAuthIdentityRepository identities,
            CredentialRepository credentials,
            OAuthLinkEventPort journal) {
        this.sudo = sudo;
        this.identities = identities;
        this.credentials = credentials;
        this.journal = journal;
    }

    /**
     * ACC-04, AUTH-55 : en mode sudo d'abord. Les liaisons du compte sont verrouillées : deux retraits concurrents des
     * deux derniers fournisseurs d'un compte sans mot de passe ne peuvent pas passer tous les deux. SEC-20 :
     * {@code OAUTH_UNLINKED} dans la même transaction.
     */
    @Override
    @Transactional
    public Unlinking unlink(UserId user, String registrationId) {
        sudo.require();
        List<OAuthProvider> linked = identities.lockLinked(user);
        Optional<OAuthProvider> provider =
                OAuthProvider.fromRegistrationId(registrationId).filter(linked::contains);
        if (provider.isEmpty()) {
            return new Unlinking.NotLinked();
        }
        if (linked.size() == 1 && !credentials.hasPassword(user)) {
            return new Unlinking.LastLoginMethod();
        }
        identities.unlink(user, provider.get());
        journal.oauthUnlinked(user, provider.get());
        return new Unlinking.Unlinked();
    }
}

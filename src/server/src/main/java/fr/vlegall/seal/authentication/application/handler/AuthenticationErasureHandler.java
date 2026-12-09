package fr.vlegall.seal.authentication.application.handler;

import fr.vlegall.seal.authentication.application.port.in.EraseCredentialsUseCase;
import fr.vlegall.seal.authentication.domain.port.out.CredentialRepository;
import fr.vlegall.seal.authentication.domain.port.out.OAuthIdentityRepository;
import fr.vlegall.seal.authentication.domain.port.out.PasswordResetTokenRepository;
import fr.vlegall.seal.common.ApplicationService;
import fr.vlegall.seal.common.UserId;
import org.springframework.transaction.annotation.Transactional;

@ApplicationService
public class AuthenticationErasureHandler implements EraseCredentialsUseCase {

    private final CredentialRepository credentials;
    private final OAuthIdentityRepository identities;
    private final PasswordResetTokenRepository tokens;

    public AuthenticationErasureHandler(
            CredentialRepository credentials, OAuthIdentityRepository identities, PasswordResetTokenRepository tokens) {
        this.credentials = credentials;
        this.identities = identities;
        this.tokens = tokens;
    }

    @Override
    @Transactional
    public void wipe(UserId user) {
        credentials.forget(user);
        identities.forgetAll(user);
        tokens.forgetAll(user);
    }
}

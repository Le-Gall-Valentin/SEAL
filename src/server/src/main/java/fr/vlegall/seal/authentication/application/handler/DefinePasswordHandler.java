package fr.vlegall.seal.authentication.application.handler;

import fr.vlegall.seal.authentication.application.port.in.DefinePasswordUseCase;
import fr.vlegall.seal.authentication.domain.model.AccountContact;
import fr.vlegall.seal.authentication.domain.model.CompromisedPasswordException;
import fr.vlegall.seal.authentication.domain.model.PasswordDefinition;
import fr.vlegall.seal.authentication.domain.port.out.AccountContactPort;
import fr.vlegall.seal.authentication.domain.port.out.CredentialRepository;
import fr.vlegall.seal.authentication.domain.port.out.SudoModePort;
import fr.vlegall.seal.common.ApplicationService;
import fr.vlegall.seal.common.ErrorCode;
import fr.vlegall.seal.common.SealException;
import fr.vlegall.seal.common.UserId;
import java.util.Optional;
import java.util.OptionalLong;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/**
 * ACC-04, ADR 0055 (décision 12) : un compte sans mot de passe, arrivé par OAuth, en définit un en mode sudo, sans
 * {@code currentPassword}. Le nouveau suit AUTH-11 et AUTH-12 ; il est journalisé et annoncé par courriel comme un
 * changement (ACC-01).
 */
@ApplicationService
public class DefinePasswordHandler implements DefinePasswordUseCase {

    private final SudoModePort sudo;
    private final AccountContactPort accounts;
    private final CredentialRepository credentials;
    private final PasswordPreparation preparation;
    private final PasswordChangeWriter writer;

    public DefinePasswordHandler(
            SudoModePort sudo,
            AccountContactPort accounts,
            CredentialRepository credentials,
            PasswordPreparation preparation,
            PasswordChangeWriter writer) {
        this.sudo = sudo;
        this.accounts = accounts;
        this.credentials = credentials;
        this.preparation = preparation;
        this.writer = writer;
    }

    /** {@code NEVER} : Argon2id ne retient aucune connexion (ADR 0020) ; l'écriture se fait dans le writer. */
    @Override
    @Transactional(propagation = Propagation.NEVER)
    public PasswordDefinition define(UserId user, String newPassword) {
        sudo.require();
        AccountContact contact =
                accounts.findActiveContact(user).orElseThrow(() -> new SealException(ErrorCode.UNAUTHENTICATED));
        if (credentials.hasPassword(user)) {
            return new PasswordDefinition.AlreadySet();
        }
        Optional<String> hash;
        try {
            hash = preparation.prepare(newPassword, contact.personalWords());
        } catch (CompromisedPasswordException e) {
            return new PasswordDefinition.CompromisedPassword();
        }
        if (hash.isEmpty()) {
            return new PasswordDefinition.WeakPassword();
        }
        OptionalLong version = writer.define(contact, hash.get());
        return version.isPresent()
                ? new PasswordDefinition.Defined(version.getAsLong())
                : new PasswordDefinition.AlreadySet();
    }
}

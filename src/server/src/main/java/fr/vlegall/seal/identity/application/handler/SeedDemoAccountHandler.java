package fr.vlegall.seal.identity.application.handler;

import fr.vlegall.seal.common.ApplicationService;
import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.identity.application.port.in.SeedDemoAccountUseCase;
import fr.vlegall.seal.identity.domain.model.DisplayName;
import fr.vlegall.seal.identity.domain.model.EmailAddress;
import fr.vlegall.seal.identity.domain.model.IdentityException;
import fr.vlegall.seal.identity.domain.model.PersonalWords;
import fr.vlegall.seal.identity.domain.model.PreparedPassword;
import fr.vlegall.seal.identity.domain.model.Username;
import fr.vlegall.seal.identity.domain.port.out.InitialPasswordPort;
import fr.vlegall.seal.identity.domain.port.out.UserRepository;
import java.util.Optional;

/**
 * OPS-04, ADR 0058 (décision 7). Comme l'inscription, le mot de passe est vérifié (AUTH-11) et haché hors de toute
 * transaction ; seules les écritures sont atomiques.
 */
@ApplicationService
public class SeedDemoAccountHandler implements SeedDemoAccountUseCase {

    private final UserRepository users;
    private final InitialPasswordPort credentials;
    private final DemoAccountWriter writer;

    public SeedDemoAccountHandler(UserRepository users, InitialPasswordPort credentials, DemoAccountWriter writer) {
        this.users = users;
        this.credentials = credentials;
        this.writer = writer;
    }

    @Override
    public Optional<UserId> seed(String rawUsername, String rawDisplayName, String rawEmail, String rawPassword) {
        Username username = Username.parse(rawUsername);
        if (users.exists(username)) {
            return Optional.empty();
        }
        // Valeurs fixées par le semeur : une valeur mal formée est une faute de programmation.
        EmailAddress email = EmailAddress.parse(rawEmail)
                .orElseThrow(() -> new IllegalArgumentException("courriel de démonstration mal formé"));
        DisplayName displayName = DisplayName.parse(rawDisplayName)
                .orElseThrow(() -> new IllegalArgumentException("nom de démonstration mal formé"));
        PreparedPassword password = credentials
                .prepare(rawPassword, PersonalWords.of(username, email))
                .orElseThrow(IdentityException.PasswordTooWeak::new);
        return Optional.of(writer.create(username, displayName, email, password));
    }
}

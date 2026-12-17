package fr.vlegall.seal.identity.application.handler;

import fr.vlegall.seal.common.ApplicationService;
import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.identity.application.handler.DemoAccountWriter.NewDemoAccount;
import fr.vlegall.seal.identity.application.port.in.SeedDemoAccountUseCase;
import fr.vlegall.seal.identity.domain.model.DisplayName;
import fr.vlegall.seal.identity.domain.model.EmailAddress;
import fr.vlegall.seal.identity.domain.model.IdentityException;
import fr.vlegall.seal.identity.domain.model.PersonalWords;
import fr.vlegall.seal.identity.domain.model.PreparedPassword;
import fr.vlegall.seal.identity.domain.model.Username;
import fr.vlegall.seal.identity.domain.port.out.InitialPasswordPort;
import fr.vlegall.seal.identity.domain.port.out.UserRepository;
import java.util.ArrayList;
import java.util.List;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * OPS-04, ADR 0058 (décision 7). Comme l'inscription, le mot de passe est vérifié (AUTH-11) et haché hors de toute
 * transaction, pour chaque compte à créer avant la première écriture : ses mots personnels changent d'un compte à
 * l'autre. Les écritures, elles, sont atomiques.
 */
@ApplicationService
public class SeedDemoAccountHandler implements SeedDemoAccountUseCase {

    private static final Logger LOG = LoggerFactory.getLogger(SeedDemoAccountHandler.class);

    private final UserRepository users;
    private final InitialPasswordPort credentials;
    private final DemoAccountWriter writer;

    public SeedDemoAccountHandler(UserRepository users, InitialPasswordPort credentials, DemoAccountWriter writer) {
        this.users = users;
        this.credentials = credentials;
        this.writer = writer;
    }

    @Override
    public List<UserId> seed(List<? extends DemoAccount> accounts, String password) {
        List<NewDemoAccount> prepared = new ArrayList<>();
        for (DemoAccount account : accounts) {
            Username username = Username.parse(account.username());
            if (users.exists(username)) {
                continue;
            }
            // Valeurs fixées par le semeur : une valeur mal formée est une faute de programmation.
            EmailAddress email = EmailAddress.parse(account.email())
                    .orElseThrow(() -> new IllegalArgumentException("courriel de démonstration mal formé"));
            if (users.activeAccountOwns(email)) {
                // SEC-21 : l'identifiant, jamais l'adresse.
                LOG.warn(
                        "OPS-04 : l'adresse de démonstration de {} appartient déjà à un autre compte, non semé",
                        username.value());
                continue;
            }
            DisplayName displayName = DisplayName.parse(account.displayName())
                    .orElseThrow(() -> new IllegalArgumentException("nom de démonstration mal formé"));
            PreparedPassword hash = credentials
                    .prepare(password, PersonalWords.of(username, email))
                    .orElseThrow(IdentityException.PasswordTooWeak::new);
            prepared.add(new NewDemoAccount(username, displayName, email, hash));
        }
        return prepared.isEmpty() ? List.of() : writer.createAll(prepared);
    }
}

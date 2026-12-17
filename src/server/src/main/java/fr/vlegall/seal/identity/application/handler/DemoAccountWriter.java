package fr.vlegall.seal.identity.application.handler;

import fr.vlegall.seal.common.ApplicationService;
import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.identity.domain.model.DisplayName;
import fr.vlegall.seal.identity.domain.model.EmailAddress;
import fr.vlegall.seal.identity.domain.model.PreparedPassword;
import fr.vlegall.seal.identity.domain.model.Username;
import fr.vlegall.seal.identity.domain.port.out.InitialPasswordPort;
import fr.vlegall.seal.identity.domain.port.out.SecurityEventPort;
import fr.vlegall.seal.identity.domain.port.out.UserRepository;
import java.time.Clock;
import java.time.Instant;
import java.util.List;
import org.springframework.transaction.annotation.Transactional;

/**
 * OPS-04 : écritures des comptes semés, dans une seule transaction : comptes actifs, hachés préparés, journal (SEC-20).
 * Réservé à {@link SeedDemoAccountHandler} (ArchitectureTest).
 */
@ApplicationService
public class DemoAccountWriter {

    /** Un compte vérifié et haché, prêt à écrire. */
    record NewDemoAccount(Username username, DisplayName displayName, EmailAddress email, PreparedPassword password) {}

    private final UserRepository users;
    private final InitialPasswordPort credentials;
    private final SecurityEventPort journal;
    private final Clock clock;

    public DemoAccountWriter(
            UserRepository users, InitialPasswordPort credentials, SecurityEventPort journal, Clock clock) {
        this.users = users;
        this.credentials = credentials;
        this.journal = journal;
        this.clock = clock;
    }

    @Transactional
    public List<UserId> createAll(List<NewDemoAccount> accounts) {
        Instant now = clock.instant();
        return accounts.stream()
                .map(account -> {
                    UserId id = users.createActive(account.username(), account.displayName(), account.email(), now);
                    credentials.store(id, account.password());
                    journal.accountRegistered(id, account.email());
                    return id;
                })
                .toList();
    }
}

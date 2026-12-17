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
import org.springframework.transaction.annotation.Transactional;

/** OPS-04 : écritures d'un compte semé, dans une seule transaction : compte actif, haché préparé, journal (SEC-20). */
@ApplicationService
public class DemoAccountWriter {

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
    public UserId create(Username username, DisplayName displayName, EmailAddress email, PreparedPassword password) {
        UserId id = users.createActive(username, displayName, email, clock.instant());
        credentials.store(id, password);
        journal.accountRegistered(id, email);
        return id;
    }
}

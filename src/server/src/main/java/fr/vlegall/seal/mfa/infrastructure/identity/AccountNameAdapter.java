package fr.vlegall.seal.mfa.infrastructure.identity;

import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.identity.application.port.in.ActiveUsernameQuery;
import fr.vlegall.seal.mfa.domain.port.out.AccountNamePort;
import java.util.Optional;
import org.springframework.stereotype.Component;

/** Demande l'identifiant d'un compte actif au contexte {@code identity}, par son port d'entrée (ADR 0008, règle 7). */
@Component
public class AccountNameAdapter implements AccountNamePort {

    private final ActiveUsernameQuery accounts;

    public AccountNameAdapter(ActiveUsernameQuery accounts) {
        this.accounts = accounts;
    }

    @Override
    public Optional<String> activeUsername(UserId user) {
        return accounts.activeUsername(user);
    }
}

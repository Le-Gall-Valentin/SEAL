package fr.vlegall.seal.identity.infrastructure.security;

import fr.vlegall.seal.common.AccountLoginState;
import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.identity.application.port.in.AccountLookupQuery;
import fr.vlegall.seal.security.session.UsableAccounts;
import org.springframework.stereotype.Component;

/** Fournit à {@code security} l'état du compte, par le cas d'usage {@link AccountLookupQuery} (ACC-07, ADR 0055). */
@Component
public class UsableAccountsProvider implements UsableAccounts {

    private final AccountLookupQuery accounts;

    public UsableAccountsProvider(AccountLookupQuery accounts) {
        this.accounts = accounts;
    }

    @Override
    public boolean usable(UserId user) {
        return accounts.loginState(user) != AccountLoginState.UNUSABLE;
    }
}

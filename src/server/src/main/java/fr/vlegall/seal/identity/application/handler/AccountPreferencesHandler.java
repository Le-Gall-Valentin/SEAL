package fr.vlegall.seal.identity.application.handler;

import fr.vlegall.seal.common.ApplicationService;
import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.identity.application.port.in.AccountPreferencesUseCase;
import fr.vlegall.seal.identity.domain.model.Preferences;
import fr.vlegall.seal.identity.domain.port.out.UserRepository;
import fr.vlegall.seal.identity.domain.port.out.UserSettingsRepository;
import org.springframework.transaction.annotation.Transactional;

/** ACC-05, ADR 0056 (décision 3) : réglages d'un compte actif seulement (SEC-03, en plus de la règle d'URL). */
@ApplicationService
public class AccountPreferencesHandler implements AccountPreferencesUseCase {

    private final UserRepository users;
    private final UserSettingsRepository settings;

    public AccountPreferencesHandler(UserRepository users, UserSettingsRepository settings) {
        this.users = users;
        this.settings = settings;
    }

    @Override
    @Transactional(readOnly = true)
    public Preferences preferences(UserId user) {
        AccountLocks.requireActive(users, user);
        return settings.preferences(user);
    }

    /** Le verrou du compte sérialise deux écritures et une suppression concurrente (ACC-07). */
    @Override
    @Transactional
    public Preferences replace(UserId user, Preferences value) {
        AccountLocks.lockActive(users, user);
        settings.savePreferences(user, value);
        return value;
    }
}

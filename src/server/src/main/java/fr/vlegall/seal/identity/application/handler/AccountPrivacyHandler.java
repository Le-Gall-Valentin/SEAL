package fr.vlegall.seal.identity.application.handler;

import fr.vlegall.seal.common.ApplicationService;
import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.identity.application.port.in.AccountPrivacyUseCase;
import fr.vlegall.seal.identity.domain.model.PrivacySettings;
import fr.vlegall.seal.identity.domain.port.out.UserRepository;
import fr.vlegall.seal.identity.domain.port.out.UserSettingsRepository;
import org.springframework.transaction.annotation.Transactional;

/** ACC-06, ADR 0056 (décision 3) : réglages d'un compte actif seulement (SEC-03, en plus de la règle d'URL). */
@ApplicationService
public class AccountPrivacyHandler implements AccountPrivacyUseCase {

    private final UserRepository users;
    private final UserSettingsRepository settings;

    public AccountPrivacyHandler(UserRepository users, UserSettingsRepository settings) {
        this.users = users;
        this.settings = settings;
    }

    @Override
    @Transactional(readOnly = true)
    public PrivacySettings privacy(UserId user) {
        AccountLocks.requireActive(users, user);
        return settings.privacy(user);
    }

    /** Le verrou du compte sérialise deux écritures et une suppression concurrente (ACC-07). */
    @Override
    @Transactional
    public PrivacySettings replace(UserId user, PrivacySettings value) {
        AccountLocks.lockActive(users, user);
        settings.savePrivacy(user, value);
        return value;
    }
}

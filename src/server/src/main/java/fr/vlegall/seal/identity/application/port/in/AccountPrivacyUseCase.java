package fr.vlegall.seal.identity.application.port.in;

import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.identity.domain.model.PrivacySettings;

/** ACC-06, ADR 0056 (décision 3) : lire et remplacer les réglages de confidentialité du compte. */
public interface AccountPrivacyUseCase {

    PrivacySettings privacy(UserId user);

    /** Remplace les trois réglages et les rend. */
    PrivacySettings replace(UserId user, PrivacySettings privacy);
}

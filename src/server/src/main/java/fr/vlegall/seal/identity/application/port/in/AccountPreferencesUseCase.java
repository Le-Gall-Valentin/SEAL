package fr.vlegall.seal.identity.application.port.in;

import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.identity.domain.model.Preferences;

/** ACC-05, ADR 0056 (décision 3) : lire et remplacer les préférences du compte. */
public interface AccountPreferencesUseCase {

    Preferences preferences(UserId user);

    /** Remplace l'objet entier et le rend. */
    Preferences replace(UserId user, Preferences preferences);
}

package fr.vlegall.seal.identity.domain.port.out;

import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.identity.domain.model.Preferences;

/** ACC-05 : colonne {@code preferences} de {@code user_settings} (ADR 0009). */
public interface PreferencesRepository {

    /** Préférences du compte ; {@link Preferences#DEFAULTS} s'il n'a rien enregistré. */
    Preferences preferences(UserId user);

    /** Remplace les préférences, en créant la ligne du compte au besoin. */
    void savePreferences(UserId user, Preferences preferences);
}

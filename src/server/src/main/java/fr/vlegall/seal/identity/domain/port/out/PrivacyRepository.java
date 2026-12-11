package fr.vlegall.seal.identity.domain.port.out;

import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.identity.domain.model.PrivacySettings;

/** ACC-06 : colonnes de confidentialité de {@code user_settings} (ADR 0009). */
public interface PrivacyRepository {

    /** Réglages de confidentialité ; {@link PrivacySettings#DEFAULTS} s'il n'a rien enregistré. */
    PrivacySettings privacy(UserId user);

    /** Remplace les réglages de confidentialité, en créant la ligne du compte au besoin. */
    void savePrivacy(UserId user, PrivacySettings privacy);
}

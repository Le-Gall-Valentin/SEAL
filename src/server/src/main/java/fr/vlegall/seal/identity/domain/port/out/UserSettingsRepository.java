package fr.vlegall.seal.identity.domain.port.out;

import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.identity.domain.model.InvitationPolicy;
import fr.vlegall.seal.identity.domain.model.Preferences;
import fr.vlegall.seal.identity.domain.model.PrivacySettings;

/** Table {@code user_settings} (ADR 0009). */
public interface UserSettingsRepository {

    /** ACC-06 : politique d'invitation du compte ; {@link InvitationPolicy#EVERYONE} s'il n'a aucun réglage enregistré. */
    InvitationPolicy invitationPolicy(UserId user);

    /** NR-04, ACC-06 : vrai si le compte envoie ses accusés de lecture ; vrai s'il n'a aucun réglage enregistré. */
    boolean readReceipts(UserId user);

    /** ACC-05 : préférences du compte ; {@link Preferences#DEFAULTS} s'il n'a rien enregistré. */
    Preferences preferences(UserId user);

    /** ACC-05 : remplace les préférences, en créant la ligne du compte au besoin. */
    void savePreferences(UserId user, Preferences preferences);

    /** ACC-06 : réglages de confidentialité ; {@link PrivacySettings#DEFAULTS} s'il n'a rien enregistré. */
    PrivacySettings privacy(UserId user);

    /** ACC-06 : remplace les réglages de confidentialité, en créant la ligne du compte au besoin. */
    void savePrivacy(UserId user, PrivacySettings privacy);
}

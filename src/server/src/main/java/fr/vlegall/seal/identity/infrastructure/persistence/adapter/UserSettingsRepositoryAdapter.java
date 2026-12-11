package fr.vlegall.seal.identity.infrastructure.persistence.adapter;

import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.identity.domain.model.InvitationPolicy;
import fr.vlegall.seal.identity.domain.model.Preferences;
import fr.vlegall.seal.identity.domain.model.PrivacySettings;
import fr.vlegall.seal.identity.domain.port.out.AccountErasurePort;
import fr.vlegall.seal.identity.domain.port.out.PreferencesRepository;
import fr.vlegall.seal.identity.domain.port.out.PrivacyRepository;
import java.util.Set;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * {@code user_settings} : un compte n'y a de ligne qu'une fois un réglage enregistré (ACC-05, ACC-06). La suppression du
 * compte l'efface (ACC-07, ADR 0056, décision 19).
 */
@Component
public class UserSettingsRepositoryAdapter implements PreferencesRepository, PrivacyRepository, AccountErasurePort {

    private static final JsonMapper JSON = JsonMapper.shared();

    private final JdbcClient jdbc;

    public UserSettingsRepositoryAdapter(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    @Override
    public Preferences preferences(UserId user) {
        return jdbc.sql("SELECT preferences::text FROM user_settings WHERE user_id = :user")
                .param("user", user.value())
                .query(String.class)
                .optional()
                .map(UserSettingsRepositoryAdapter::readPreferences)
                .orElse(Preferences.DEFAULTS);
    }

    @Override
    public void savePreferences(UserId user, Preferences preferences) {
        jdbc.sql("INSERT INTO user_settings (user_id, preferences) VALUES (:user, CAST(:json AS jsonb))"
                        + " ON CONFLICT (user_id) DO UPDATE SET preferences = EXCLUDED.preferences")
                .param("user", user.value())
                .param("json", JSON.writeValueAsString(preferences))
                .update();
    }

    @Override
    public PrivacySettings privacy(UserId user) {
        return jdbc.sql("SELECT invitation_policy, read_receipts, typing_indicators FROM user_settings"
                        + " WHERE user_id = :user")
                .param("user", user.value())
                .query((row, n) -> new PrivacySettings(
                        InvitationPolicy.valueOf(row.getString("invitation_policy")),
                        row.getBoolean("read_receipts"),
                        row.getBoolean("typing_indicators")))
                .optional()
                .orElse(PrivacySettings.DEFAULTS);
    }

    @Override
    public void savePrivacy(UserId user, PrivacySettings privacy) {
        jdbc.sql("INSERT INTO user_settings (user_id, invitation_policy, read_receipts, typing_indicators)"
                        + " VALUES (:user, :policy, :receipts, :typing) ON CONFLICT (user_id) DO UPDATE SET"
                        + " invitation_policy = EXCLUDED.invitation_policy, read_receipts = EXCLUDED.read_receipts,"
                        + " typing_indicators = EXCLUDED.typing_indicators")
                .param("user", user.value())
                .param("policy", privacy.invitationPolicy().name())
                .param("receipts", privacy.readReceipts())
                .param("typing", privacy.typingIndicators())
                .update();
    }

    @Override
    public void wipe(UserId user) {
        jdbc.sql("DELETE FROM user_settings WHERE user_id = :user")
                .param("user", user.value())
                .update();
    }

    /**
     * La colonne vaut {@code '{}'} pour une ligne créée par la confidentialité : chaque champ absent, d'un autre type ou
     * hors liste reprend son propre défaut, pour qu'une ligne ancienne ne casse jamais la lecture.
     */
    private static Preferences readPreferences(String json) {
        JsonNode node = JSON.readTree(json);
        Preferences d = Preferences.DEFAULTS;
        JsonNode n = node.path("notifications");
        JsonNode lock = node.path("lockAfterMinutes");
        return new Preferences(
                choice(node.path("theme"), Preferences.THEMES, d.theme()),
                choice(node.path("language"), Preferences.LANGUAGES, d.language()),
                choice(node.path("textSize"), Preferences.TEXT_SIZES, d.textSize()),
                choice(node.path("density"), Preferences.DENSITIES, d.density()),
                choice(node.path("sendWith"), Preferences.SEND_KEYS, d.sendWith()),
                choice(node.path("timeFormat"), Preferences.TIME_FORMATS, d.timeFormat()),
                new Preferences.Notifications(
                        flag(n.path("desktop"), d.notifications().desktop()),
                        flag(n.path("sound"), d.notifications().sound()),
                        flag(n.path("preview"), d.notifications().preview())),
                lock.isInt() && Preferences.LOCK_DELAYS.contains(lock.intValue())
                        ? lock.intValue()
                        : d.lockAfterMinutes());
    }

    private static String choice(JsonNode value, Set<String> allowed, String fallback) {
        return value.isString() && allowed.contains(value.stringValue()) ? value.stringValue() : fallback;
    }

    private static boolean flag(JsonNode value, boolean fallback) {
        return value.isBoolean() ? value.booleanValue() : fallback;
    }
}

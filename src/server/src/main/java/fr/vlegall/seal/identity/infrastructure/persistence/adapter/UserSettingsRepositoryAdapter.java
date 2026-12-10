package fr.vlegall.seal.identity.infrastructure.persistence.adapter;

import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.identity.domain.model.InvitationPolicy;
import fr.vlegall.seal.identity.domain.model.Preferences;
import fr.vlegall.seal.identity.domain.model.PrivacySettings;
import fr.vlegall.seal.identity.domain.port.out.UserSettingsRepository;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/** {@code user_settings} : un compte n'y a de ligne qu'une fois un réglage enregistré (ACC-05, ACC-06). */
@Component
public class UserSettingsRepositoryAdapter implements UserSettingsRepository {

    private static final JsonMapper JSON = JsonMapper.shared();

    private final JdbcClient jdbc;

    public UserSettingsRepositoryAdapter(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    @Override
    public InvitationPolicy invitationPolicy(UserId user) {
        return jdbc.sql("SELECT invitation_policy FROM user_settings WHERE user_id = :user")
                .param("user", user.value())
                .query(String.class)
                .optional()
                .map(InvitationPolicy::valueOf)
                .orElse(InvitationPolicy.EVERYONE);
    }

    @Override
    public boolean readReceipts(UserId user) {
        return jdbc.sql("SELECT read_receipts FROM user_settings WHERE user_id = :user")
                .param("user", user.value())
                .query(Boolean.class)
                .optional()
                .orElse(true);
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

    /**
     * La colonne vaut {@code '{}'} pour une ligne créée par la confidentialité : chaque champ absent ou hors liste reprend
     * son défaut, champ par champ, pour qu'une ligne ancienne ne casse jamais la lecture.
     */
    private static Preferences readPreferences(String json) {
        JsonNode node = JSON.readTree(json);
        Preferences d = Preferences.DEFAULTS;
        JsonNode n = node.path("notifications");
        try {
            return new Preferences(
                    node.path("theme").asString(d.theme()),
                    node.path("language").asString(d.language()),
                    node.path("textSize").asString(d.textSize()),
                    node.path("density").asString(d.density()),
                    node.path("sendWith").asString(d.sendWith()),
                    node.path("timeFormat").asString(d.timeFormat()),
                    new Preferences.Notifications(
                            n.path("desktop").asBoolean(d.notifications().desktop()),
                            n.path("sound").asBoolean(d.notifications().sound()),
                            n.path("preview").asBoolean(d.notifications().preview())),
                    node.path("lockAfterMinutes").asInt(d.lockAfterMinutes()));
        } catch (IllegalArgumentException outdated) {
            return d;
        }
    }
}

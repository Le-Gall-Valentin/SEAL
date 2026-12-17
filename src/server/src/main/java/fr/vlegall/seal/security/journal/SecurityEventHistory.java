package fr.vlegall.seal.security.journal;

import fr.vlegall.seal.common.Page;
import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.security.session.TruncatedIp;
import fr.vlegall.seal.security.session.UserAgentSummary;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.EnumSet;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * ACC-08, ADR 0058 (décisions 2 et 3) : lecture du journal {@code security_events} pour son titulaire. Liste blanche
 * des types montrés ; une seule valeur de détail, par liste blanche ; appareil et adresse tronquée comme ceux des
 * sessions. Ni les détails bruts (identifiant de corrélation, numéros de série, courriels masqués) ni le User-Agent
 * brut ne sortent d'ici.
 */
@Service
public class SecurityEventHistory {

    /**
     * Types montrés : la sécurité du compte. Exclus : rotation des sous-clés (bruit), amitiés (social) et suppression du
     * compte, que son titulaire ne peut plus lire.
     */
    static final Set<SecurityEventType> SHOWN = EnumSet.of(
            SecurityEventType.ACCOUNT_REGISTERED,
            SecurityEventType.LOGIN_SUCCEEDED,
            SecurityEventType.LOGIN_FAILED,
            SecurityEventType.LOGOUT,
            SecurityEventType.SESSION_REVOKED,
            SecurityEventType.PASSWORD_CHANGED,
            SecurityEventType.PASSWORD_RESET,
            SecurityEventType.EMAIL_CHANGED,
            SecurityEventType.TOTP_ENABLED,
            SecurityEventType.TOTP_DISABLED,
            SecurityEventType.RECOVERY_CODES_REGENERATED,
            SecurityEventType.OAUTH_LINKED,
            SecurityEventType.OAUTH_UNLINKED,
            SecurityEventType.IDENTITY_KEY_PUBLISHED,
            SecurityEventType.IDENTITY_KEY_RESET,
            SecurityEventType.RECOVERY_KEY_REGENERATED,
            SecurityEventType.RATE_LIMIT_EXCEEDED);

    /** Une connexion par mot de passe ne note aucune méthode dans le journal (ADR 0021). */
    static final String PASSWORD = "password";

    private static final JsonMapper JSON = JsonMapper.shared();

    /** Un événement montré, tel que la base le rend. */
    public record Shown(
            UUID id,
            String type,
            Instant occurredAt,
            @Nullable String ipPrefix,
            @Nullable String browser,
            @Nullable String os,
            @Nullable String detail) {}

    private final JdbcClient jdbc;

    public SecurityEventHistory(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    /** Les événements montrés du compte, du plus récent au plus ancien ; {@code before} borne la lecture. */
    public Page<Shown> page(UserId user, Optional<UUID> before, int limit) {
        List<Shown> rows = jdbc.sql("SELECT id, type, host(ip) AS ip, user_agent, details, created_at"
                        + " FROM security_events WHERE user_id = :user AND type IN (:types)"
                        + " AND (CAST(:before AS uuid) IS NULL OR id < CAST(:before AS uuid))"
                        + " ORDER BY id DESC LIMIT :limit")
                .param("user", user.value())
                .param("types", SHOWN.stream().map(Enum::name).toList())
                .param("before", before.orElse(null))
                .param("limit", limit + 1)
                .query((rs, rowNum) -> {
                    String type = rs.getString("type");
                    UserAgentSummary device = UserAgentSummary.of(rs.getString("user_agent"));
                    return new Shown(
                            rs.getObject("id", UUID.class),
                            type,
                            rs.getObject("created_at", OffsetDateTime.class).toInstant(),
                            TruncatedIp.of(rs.getString("ip")),
                            device.browser(),
                            device.os(),
                            detail(SecurityEventType.valueOf(type), details(rs.getString("details"))));
                })
                .list();
        return Page.cut(rows, limit, Shown::id);
    }

    private static Map<String, String> details(@Nullable String json) {
        if (json == null) {
            return Map.of();
        }
        JsonNode node = JSON.readTree(json);
        Map<String, String> values = new HashMap<>();
        node.properties().forEach(entry -> {
            if (entry.getValue().isString()) {
                values.put(entry.getKey(), entry.getValue().asString());
            }
        });
        return values;
    }

    /** ADR 0058, décision 3 : une seule valeur, par liste blanche ; tout le reste du détail est ignoré. */
    static @Nullable String detail(SecurityEventType type, Map<String, String> details) {
        return switch (type) {
            case LOGIN_FAILED -> {
                String provider = details.get("provider");
                if (provider != null) {
                    yield provider;
                }
                yield details.getOrDefault("method", PASSWORD);
            }
            // 14.2 : une connexion réussie ne rend que son fournisseur ; la méthode ne sort que pour un refus.
            case LOGIN_SUCCEEDED, OAUTH_LINKED, OAUTH_UNLINKED -> details.get("provider");
            case SESSION_REVOKED -> details.get("sessions");
            default -> null;
        };
    }
}

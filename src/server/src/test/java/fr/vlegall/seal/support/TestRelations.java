package fr.vlegall.seal.support;

import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * Relations écrites directement en base, sans passer par les routes : amitiés, compte supprimé et conversations, pour
 * les tests qui en ont besoin comme point de départ.
 */
public final class TestRelations {

    private TestRelations() {}

    /** Compte actif écrit en base, sans inscription ni session : pour les tests qui n'appellent pas les routes. */
    public static UUID activeUser(JdbcClient jdbc) {
        String username = "rel" + UUID.randomUUID().toString().replace("-", "").substring(0, 12);
        return jdbc.sql("INSERT INTO users (username, display_name, email, status)"
                        + " VALUES (?, 'Nom', CAST(? AS citext), 'ACTIVE') RETURNING id")
                .param(username)
                .param(username + "@exemple.ca")
                .query(UUID.class)
                .single();
    }

    /** Amitié entre {@code a} et {@code b}, sans invitation. */
    public static void befriend(JdbcClient jdbc, UUID a, UUID b) {
        jdbc.sql("INSERT INTO friendships (user_low, user_high) VALUES (LEAST(:a, :b), GREATEST(:a, :b))")
                .param("a", a)
                .param("b", b)
                .update();
    }

    /** FRD-11 : amitié retirée. */
    public static void unfriend(JdbcClient jdbc, UUID a, UUID b) {
        jdbc.sql("DELETE FROM friendships WHERE user_low = LEAST(:a, :b) AND user_high = GREATEST(:a, :b)")
                .param("a", a)
                .param("b", b)
                .update();
    }

    /** Compte supprimé (ACC-07), donc plus actif ; adresse et nom affiché effacés comme en production (SEC-24). */
    public static void deactivate(JdbcClient jdbc, UUID user) {
        jdbc.sql("UPDATE users SET status = 'DELETED', email = NULL, display_name = NULL, deleted_at = now()"
                        + " WHERE id = ?")
                .param(user)
                .update();
    }

    /** CNV-01 : conversation directe entre {@code a} et {@code b}. */
    public static UUID direct(JdbcClient jdbc, UUID a, UUID b) {
        UUID id = jdbc.sql("INSERT INTO conversations (type, direct_key, created_by) VALUES ('DIRECT',"
                        + " LEAST(:a, :b)::text || ':' || GREATEST(:a, :b)::text, :a) RETURNING id")
                .param("a", a)
                .param("b", b)
                .query(UUID.class)
                .single();
        join(jdbc, id, a, "MEMBER");
        join(jdbc, id, b, "MEMBER");
        return id;
    }

    /** GRP-01 : groupe « Ski » administré par {@code admin}, avec {@code members}. */
    public static UUID group(JdbcClient jdbc, UUID admin, UUID... members) {
        UUID id = jdbc.sql("INSERT INTO conversations (type, name, created_by) VALUES ('GROUP', 'Ski', ?) RETURNING id")
                .param(admin)
                .query(UUID.class)
                .single();
        join(jdbc, id, admin, "ADMIN");
        for (UUID member : members) {
            join(jdbc, id, member, "MEMBER");
        }
        return id;
    }

    /** GRP-03 : {@code user} quitte {@code conversation} et perd son rôle, comme en production (ADR 0046, point 4). */
    public static void leave(JdbcClient jdbc, UUID conversation, UUID user) {
        jdbc.sql(
                        "UPDATE conversation_members m SET left_at = now(), left_seq = c.last_server_seq, role = 'MEMBER'"
                                + " FROM conversations c WHERE c.id = m.conversation_id AND m.conversation_id = ? AND m.user_id = ?")
                .param(conversation)
                .param(user)
                .update();
        jdbc.sql(
                        "UPDATE membership_periods p SET left_seq = c.last_server_seq FROM conversations c"
                                + " WHERE c.id = p.conversation_id AND p.conversation_id = ? AND p.user_id = ? AND p.left_seq IS NULL")
                .param(conversation)
                .param(user)
                .update();
    }

    private static void join(JdbcClient jdbc, UUID conversation, UUID user, String role) {
        jdbc.sql("INSERT INTO conversation_members (conversation_id, user_id, role, joined_seq) VALUES (?, ?, ?, 0)")
                .param(conversation)
                .param(user)
                .param(role)
                .update();
        jdbc.sql("INSERT INTO membership_periods (conversation_id, user_id, joined_seq) VALUES (?, ?, 0)")
                .param(conversation)
                .param(user)
                .update();
    }
}

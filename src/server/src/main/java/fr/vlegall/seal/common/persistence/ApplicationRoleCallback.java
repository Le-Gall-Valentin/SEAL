package fr.vlegall.seal.common.persistence;

import java.sql.Connection;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.Arrays;
import java.util.Objects;
import org.flywaydb.core.api.callback.Callback;
import org.flywaydb.core.api.callback.Context;
import org.flywaydb.core.api.callback.Event;
import org.postgresql.PGConnection;
import org.springframework.boot.jdbc.autoconfigure.JdbcConnectionDetails;
import org.springframework.stereotype.Component;

/**
 * DATA-05, ADR 0057 (décisions 4 et 13) : après chaque migration, sous le rôle propriétaire de Flyway, le rôle limité
 * {@code seal_app} est remis dans son état attendu, puis reçoit le droit de se connecter avec le mot de passe de la
 * source de données de l'application ({@code SEAL_DB_APP_PASSWORD}).
 *
 * <ul>
 *   <li>Attributs réaffirmés et réglages de rôle effacés : une injection SQL sous {@code seal_app} ne peut laisser
 *       aucun réglage durable (lecture seule, délai d'une milliseconde) qui survivrait au redémarrage.
 *   <li>Échec fermé si {@code seal_app} est membre d'un rôle, ou si la source de données ne se connecte pas sous
 *       {@code seal_app}.
 *   <li>Un verrou consultatif, levé à la fin de la transaction du callback, sérialise deux démarrages simultanés.
 *   <li>SEC-21 : le pilote calcule l'empreinte SCRAM-SHA-256, seule à partir vers la base ; un échec ne remonte que son
 *       état SQL, jamais le message du pilote qui pourrait citer la requête.
 * </ul>
 */
@Component
public class ApplicationRoleCallback implements Callback {

    static final String ROLE = "seal_app";

    /** Verrou consultatif qui sérialise les démarrages simultanés autour de {@link #ROLE}. */
    public static final long LOCK_KEY = 0x5EA1_DA7A_05L;

    private static final String ATTRIBUTES =
            "ALTER ROLE " + ROLE + " LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS";

    private static final String RESET_SETTINGS = "DO $$ BEGIN"
            + " EXECUTE format('ALTER ROLE " + ROLE + " IN DATABASE %I RESET ALL', current_database());"
            + " ALTER ROLE " + ROLE + " RESET ALL; END $$";

    private static final String MEMBERSHIPS =
            "SELECT EXISTS (SELECT 1 FROM pg_auth_members WHERE member = '" + ROLE + "'::regrole)";

    private final JdbcConnectionDetails dataSource;

    public ApplicationRoleCallback(JdbcConnectionDetails dataSource) {
        this.dataSource = dataSource;
    }

    @Override
    public boolean supports(Event event, Context context) {
        return event == Event.AFTER_MIGRATE;
    }

    @Override
    public boolean canHandleInTransaction(Event event, Context context) {
        return true;
    }

    @Override
    public void handle(Event event, Context context) {
        String password = Objects.requireNonNullElse(dataSource.getPassword(), "");
        if (!ROLE.equals(dataSource.getUsername())) {
            throw new IllegalStateException("La source de données doit se connecter sous " + ROLE + " (DATA-05)");
        }
        if (password.isBlank()) {
            throw new IllegalStateException("SEAL_DB_APP_PASSWORD est vide, lancez scripts/gen-certs.sh");
        }
        Connection connection = context.getConnection();
        char[] secret = password.toCharArray();
        try (Statement role = connection.createStatement()) {
            role.execute("SELECT pg_advisory_xact_lock(" + LOCK_KEY + ")");
            if (isMember(role)) {
                throw new IllegalStateException("Le rôle " + ROLE + " est membre d'un autre rôle (DATA-05)");
            }
            role.execute(ATTRIBUTES);
            role.execute(RESET_SETTINGS);
            connection.unwrap(PGConnection.class).alterUserPassword(ROLE, secret, "scram-sha-256");
        } catch (SQLException e) {
            throw new IllegalStateException(
                    "Le rôle " + ROLE + " n'a pas pu être préparé (SQLSTATE " + e.getSQLState() + ")");
        } finally {
            Arrays.fill(secret, '\0');
        }
    }

    private static boolean isMember(Statement role) throws SQLException {
        try (ResultSet memberships = role.executeQuery(MEMBERSHIPS)) {
            return memberships.next() && memberships.getBoolean(1);
        }
    }

    @Override
    public String getCallbackName() {
        return "DATA-05 : " + ROLE;
    }
}

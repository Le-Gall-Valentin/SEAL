package fr.vlegall.seal.common.persistence;

import java.sql.Connection;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.Arrays;
import org.flywaydb.core.api.callback.Callback;
import org.flywaydb.core.api.callback.Context;
import org.flywaydb.core.api.callback.Event;
import org.postgresql.PGConnection;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

/**
 * DATA-05, ADR 0057 (décision 4) : après chaque migration, sous le rôle propriétaire de Flyway, le rôle limité
 * {@code seal_app} reçoit le droit de se connecter avec le mot de passe de la source de données de l'application
 * ({@code SEAL_DB_APP_PASSWORD}). SEC-21 : le pilote calcule lui-même l'empreinte SCRAM-SHA-256 ; le mot de passe ne
 * part jamais vers la base, et un échec ne remonte que son état SQL, jamais le message du pilote qui pourrait citer la
 * requête. Sans mot de passe, le démarrage échoue.
 */
@Component
public class ApplicationRoleCallback implements Callback {

    static final String ROLE = "seal_app";

    private final String password;

    public ApplicationRoleCallback(@Value("${spring.datasource.password:}") String password) {
        this.password = password;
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
        if (password.isBlank()) {
            throw new IllegalStateException("SEAL_DB_APP_PASSWORD est vide, lancez scripts/gen-certs.sh");
        }
        Connection connection = context.getConnection();
        char[] secret = password.toCharArray();
        try (Statement login = connection.createStatement()) {
            login.execute("ALTER ROLE " + ROLE + " LOGIN");
            connection.unwrap(PGConnection.class).alterUserPassword(ROLE, secret, "scram-sha-256");
        } catch (SQLException e) {
            throw new IllegalStateException(
                    "Le rôle " + ROLE + " n'a pas pu recevoir son mot de passe (SQLSTATE " + e.getSQLState() + ")");
        } finally {
            Arrays.fill(secret, '\0');
        }
    }

    @Override
    public String getCallbackName() {
        return "DATA-05 : " + ROLE;
    }
}

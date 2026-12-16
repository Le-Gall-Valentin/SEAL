package fr.vlegall.seal.common.persistence;

import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.SQLException;
import java.sql.Statement;
import org.flywaydb.core.api.callback.Callback;
import org.flywaydb.core.api.callback.Context;
import org.flywaydb.core.api.callback.Event;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

/**
 * DATA-05, ADR 0057 (décision 4) : après chaque migration, sous le rôle propriétaire de Flyway, le rôle limité
 * {@code seal_app} reçoit le droit de se connecter avec le mot de passe de la source de données de l'application
 * ({@code SEAL_DB_APP_PASSWORD}). Le mot de passe passe par un paramètre lié, jamais par le texte d'une requête : il
 * n'apparaît ni dans une trace ni dans un message d'erreur (SEC-21). Sans mot de passe, le démarrage échoue.
 */
@Component
public class ApplicationRoleCallback implements Callback {

    static final String ROLE = "seal_app";

    private static final String SETTING = "seal.app_password";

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
        try (PreparedStatement setting = connection.prepareStatement("SELECT set_config(?, ?, false)");
                Statement alter = connection.createStatement()) {
            setting.setString(1, SETTING);
            setting.setString(2, password);
            setting.execute();
            alter.execute("DO $$ BEGIN EXECUTE format('ALTER ROLE " + ROLE + " LOGIN PASSWORD %L', current_setting('"
                    + SETTING + "')); END $$");
            alter.execute("RESET " + SETTING);
        } catch (SQLException e) {
            throw new IllegalStateException("Le rôle " + ROLE + " n'a pas pu recevoir son mot de passe", e);
        }
    }

    @Override
    public String getCallbackName() {
        return "DATA-05 : " + ROLE;
    }
}

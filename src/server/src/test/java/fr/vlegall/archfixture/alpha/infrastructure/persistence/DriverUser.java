package fr.vlegall.archfixture.alpha.infrastructure.persistence;

import java.sql.Connection;
import java.sql.SQLException;
import org.postgresql.PGConnection;

/** Interdit : un adaptateur passe par JDBC et Spring, jamais par les classes propres au pilote (DATA-05). */
public class DriverUser {
    void use(Connection connection) throws SQLException {
        connection.unwrap(PGConnection.class).getBackendPID();
    }
}

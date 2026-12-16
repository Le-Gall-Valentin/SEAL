package fr.vlegall.archfixture.common.persistence;

import java.sql.Connection;
import java.sql.SQLException;
import org.postgresql.PGConnection;

/** Permis : common.persistence est le seul à parler au pilote PostgreSQL (DATA-05, ADR 0057). */
public class FixtureRoleSetup {
    void setUp(Connection connection) throws SQLException {
        connection.unwrap(PGConnection.class).alterUserPassword("seal_app", new char[0], "scram-sha-256");
    }
}

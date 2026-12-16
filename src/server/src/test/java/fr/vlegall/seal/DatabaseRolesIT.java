package fr.vlegall.seal;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import fr.vlegall.seal.support.SealIntegrationTest;
import java.sql.SQLException;
import java.util.List;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.core.NestedExceptionUtils;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * DATA-05, ADR 0057 (décision 4) : l'application se connecte sous le rôle limité {@code seal_app}, qui lit et écrit
 * les données sans jamais toucher au schéma ; les migrations passent par le rôle propriétaire.
 */
@SealIntegrationTest
@DisplayName("DATA-05 : moindre privilège en base")
class DatabaseRolesIT {

    /** SQLSTATE de PostgreSQL pour un droit manquant. */
    private static final String INSUFFICIENT_PRIVILEGE = "42501";

    @Autowired
    private JdbcClient jdbc;

    @Autowired
    private TestcontainersConfiguration.OwnerJdbc owner;

    /** Refusé par PostgreSQL faute de droit, quelle que soit la traduction de Spring (42501). */
    private static void refused(Runnable statement) {
        assertThatThrownBy(statement::run)
                .isInstanceOf(DataAccessException.class)
                .extracting(e -> NestedExceptionUtils.getMostSpecificCause(e))
                .isInstanceOfSatisfying(
                        SQLException.class, e -> assertThat(e.getSQLState()).isEqualTo(INSUFFICIENT_PRIVILEGE));
    }

    @Test
    @DisplayName("DATA-05 : l'application est connectée sous seal_app, sans aucun attribut de super-utilisateur")
    void data05ApplicationRunsAsTheLimitedRole() {
        assertThat(jdbc.sql("SELECT current_user").query(String.class).single()).isEqualTo("seal_app");
        assertThat(jdbc.sql("SELECT rolsuper OR rolcreaterole OR rolcreatedb OR rolbypassrls FROM pg_roles"
                                + " WHERE rolname = current_user")
                        .query(Boolean.class)
                        .single())
                .isFalse();
    }

    @Test
    @DisplayName("DATA-05 : seal_app lit, insère, modifie et supprime des données")
    void data05LimitedRoleReadsAndWritesData() {
        jdbc.sql("INSERT INTO spring_session (primary_id, session_id, creation_time, last_access_time,"
                        + " max_inactive_interval, expiry_time) VALUES ('zz-data05', 'zz-data05', 0, 0, 60, 0)")
                .update();
        jdbc.sql("UPDATE spring_session SET last_access_time = 1 WHERE primary_id = 'zz-data05'")
                .update();
        assertThat(jdbc.sql("SELECT last_access_time FROM spring_session WHERE primary_id = 'zz-data05'")
                        .query(Long.class)
                        .single())
                .isEqualTo(1);
        jdbc.sql("DELETE FROM spring_session WHERE primary_id = 'zz-data05'").update();
    }

    @Test
    @DisplayName("DATA-05 : seal_app ne crée, ne modifie, ne vide ni ne supprime aucune table, historique des"
            + " migrations compris")
    void data05LimitedRoleCannotTouchTheSchema() {
        for (String statement : List.of(
                "CREATE TABLE zz_intrus (id int)",
                "ALTER TABLE users ADD COLUMN zz_intrus int",
                "DROP TABLE users",
                "TRUNCATE users",
                "CREATE FUNCTION zz_intrus() RETURNS int LANGUAGE sql AS 'SELECT 1'",
                "UPDATE flyway_schema_history SET success = true",
                "DELETE FROM flyway_schema_history")) {
            refused(() -> jdbc.sql(statement).update());
        }
    }

    @Test
    @DisplayName("DATA-05 : une table créée plus tard par une migration du propriétaire est lisible et modifiable")
    void data05FutureTablesAreGrantedByDefault() {
        owner.jdbc().sql("CREATE TABLE zz_migration_future (id int)").update();
        try {
            jdbc.sql("INSERT INTO zz_migration_future (id) VALUES (1)").update();
            assertThat(jdbc.sql("SELECT id FROM zz_migration_future")
                            .query(Integer.class)
                            .list())
                    .containsExactly(1);
        } finally {
            owner.jdbc().sql("DROP TABLE zz_migration_future").update();
        }
    }
}

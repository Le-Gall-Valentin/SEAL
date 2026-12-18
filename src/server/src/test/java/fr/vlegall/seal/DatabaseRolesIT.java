package fr.vlegall.seal;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import fr.vlegall.seal.common.persistence.ApplicationRoleCallback;
import fr.vlegall.seal.support.SealIntegrationTest;
import java.sql.Connection;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;
import org.flywaydb.core.Flyway;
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

    @Autowired
    private Flyway flyway;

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
            + " migrations compris, ne crée ni objet temporaire, ni large object, ni extension, et ne lit ni n'écrit"
            + " aucun fichier du serveur")
    void data05LimitedRoleCannotTouchTheSchema() {
        for (String statement : List.of(
                "CREATE TABLE zz_intrus (id int)",
                "ALTER TABLE users ADD COLUMN zz_intrus int",
                "DROP TABLE users",
                "TRUNCATE users",
                "CREATE FUNCTION zz_intrus() RETURNS int LANGUAGE sql AS 'SELECT 1'",
                "CREATE TEMP TABLE users (id int)",
                "CREATE FUNCTION pg_temp.zz_intrus() RETURNS int LANGUAGE sql AS 'SELECT 1'",
                "DO $$ BEGIN PERFORM lo_creat(-1); END $$",
                "DO $$ BEGIN PERFORM lo_create(0); END $$",
                "DO $$ BEGIN PERFORM lo_from_bytea(0, '\\x00'::bytea); END $$",
                "CREATE EXTENSION pgcrypto",
                "COPY users TO '/tmp/zz_intrus'",
                "COPY users (username) FROM '/etc/hostname'",
                "DO $$ BEGIN PERFORM pg_read_file('/etc/hostname'); END $$",
                "DO $$ BEGIN PERFORM pg_read_binary_file('/etc/hostname'); END $$",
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

    @Test
    @DisplayName("KEY-15, ADR 0059 : seal_app lit le journal de transparence, sans pouvoir en modifier ni effacer une"
            + " feuille")
    void key15TransparencyLogIsAppendOnly() {
        refused(() ->
                jdbc.sql("UPDATE transparency_log SET leaf_hash = leaf_hash").update());
        refused(() -> jdbc.sql("DELETE FROM transparency_log").update());
        refused(() -> jdbc.sql("TRUNCATE transparency_log").update());
        assertThat(jdbc.sql("SELECT count(*) >= 0 FROM transparency_log")
                        .query(Boolean.class)
                        .single())
                .isTrue();
    }

    @Test
    @DisplayName("DATA-05, SEC-20 : seal_app ajoute au journal de sécurité et le lit, sans pouvoir le modifier ni"
            + " l'effacer")
    void data05SecurityJournalIsAppendOnly() {
        jdbc.sql("INSERT INTO security_events (type) VALUES ('ZZ_DATA05')").update();
        try {
            assertThat(jdbc.sql("SELECT count(*) FROM security_events WHERE type = 'ZZ_DATA05'")
                            .query(Integer.class)
                            .single())
                    .isEqualTo(1);
            refused(() -> jdbc.sql("UPDATE security_events SET type = 'ZZ_EFFACE' WHERE type = 'ZZ_DATA05'")
                    .update());
            refused(() -> jdbc.sql("DELETE FROM security_events WHERE type = 'ZZ_DATA05'")
                    .update());
        } finally {
            owner.jdbc()
                    .sql("DELETE FROM security_events WHERE type = 'ZZ_DATA05'")
                    .update();
        }
    }

    @Test
    @DisplayName("DATA-05 : un réglage que seal_app pose sur son propre rôle est effacé au démarrage suivant")
    void data05RoleSettingsAreResetOnStartup() {
        try {
            jdbc.sql("ALTER ROLE seal_app SET default_transaction_read_only = on")
                    .update();
            jdbc.sql("ALTER ROLE seal_app SET statement_timeout = '1ms'").update();
            flyway.migrate();
            assertThat(roleSettings()).isZero();
        } finally {
            owner.jdbc().sql("ALTER ROLE seal_app RESET ALL").update();
        }
    }

    @Test
    @DisplayName("DATA-05 : un réglage posé sur seal_app pour la seule base de SEAL est effacé au démarrage suivant")
    void data05PerDatabaseRoleSettingsAreResetOnStartup() {
        try {
            owner.jdbc()
                    .sql("DO $$ BEGIN EXECUTE format('ALTER ROLE seal_app IN DATABASE %I SET"
                            + " default_transaction_read_only = on', current_database()); END $$")
                    .update();
            flyway.migrate();
            assertThat(roleSettings()).isZero();
        } finally {
            owner.jdbc()
                    .sql("DO $$ BEGIN EXECUTE format('ALTER ROLE seal_app IN DATABASE %I RESET ALL',"
                            + " current_database()); END $$")
                    .update();
        }
    }

    @Test
    @DisplayName("DATA-05 : un attribut ajouté à seal_app hors des migrations est retiré au démarrage suivant")
    void data05RoleAttributesAreRestoredOnStartup() {
        try {
            owner.jdbc()
                    .sql("ALTER ROLE seal_app SUPERUSER CREATEDB CREATEROLE INHERIT REPLICATION BYPASSRLS"
                            + " CONNECTION LIMIT 5 VALID UNTIL '2100-01-01'")
                    .update();
            flyway.migrate();
            assertThat(owner.jdbc()
                            .sql("SELECT rolcanlogin AND NOT (rolsuper OR rolcreatedb OR rolcreaterole OR rolinherit"
                                    + " OR rolreplication OR rolbypassrls) AND rolconnlimit = -1"
                                    + " AND (rolvaliduntil IS NULL OR rolvaliduntil = 'infinity')"
                                    + " FROM pg_roles WHERE rolname = 'seal_app'")
                            .query(Boolean.class)
                            .single())
                    .isTrue();
        } finally {
            owner.jdbc()
                    .sql("ALTER ROLE seal_app NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS"
                            + " CONNECTION LIMIT -1 VALID UNTIL 'infinity'")
                    .update();
        }
    }

    @Test
    @DisplayName("DATA-05 : si seal_app est membre d'un rôle, le démarrage échoue (échec fermé)")
    void data05RoleMembershipFailsClosed() {
        owner.jdbc().sql("GRANT pg_read_server_files TO seal_app").update();
        try {
            assertThatThrownBy(flyway::migrate).hasStackTraceContaining("membre");
        } finally {
            owner.jdbc().sql("REVOKE pg_read_server_files FROM seal_app").update();
        }
    }

    @Test
    @DisplayName("DATA-05 : deux démarrages simultanés modifient seal_app l'un après l'autre")
    void data05ConcurrentStartupsAreSerialized() throws Exception {
        owner.jdbc().sql("ALTER ROLE seal_app SET statement_timeout = '1h'").update();
        try (Connection other = owner.dataSource().getConnection()) {
            other.setAutoCommit(false);
            try (Statement lock = other.createStatement()) {
                lock.execute("SELECT pg_advisory_xact_lock(" + ApplicationRoleCallback.LOCK_KEY + ")");
                // Une autre instance, au milieu de sa propre préparation de seal_app.
                lock.execute("ALTER ROLE seal_app SET statement_timeout = '2h'");
            }
            CompletableFuture<Void> startup = CompletableFuture.runAsync(flyway::migrate);
            long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(20);
            while (waitingForTheLock() == 0) {
                assertThat(System.nanoTime())
                        .as("le second démarrage attend le verrou")
                        .isLessThan(deadline);
                assertThat(startup).isNotDone();
                Thread.sleep(20);
            }
            other.commit();
            startup.get(30, TimeUnit.SECONDS);
            assertThat(roleSettings()).isZero();
        } finally {
            owner.jdbc().sql("ALTER ROLE seal_app RESET ALL").update();
        }
    }

    @Test
    @DisplayName("SEC-20 : une suppression physique de compte vide user_id du journal, sous le propriétaire")
    void sec20PhysicalDeletionNullsTheJournalUser() {
        UUID user = jdbc.sql("INSERT INTO users (username, display_name) VALUES ('zzdata05', 'Z') RETURNING id")
                .query(UUID.class)
                .single();
        jdbc.sql("INSERT INTO security_events (user_id, type) VALUES (?, 'ZZ_DATA05')")
                .param(user)
                .update();
        try {
            jdbc.sql("DELETE FROM users WHERE id = ?").param(user).update();
            assertThat(jdbc.sql("SELECT count(*) FROM security_events WHERE type = 'ZZ_DATA05' AND user_id IS NULL")
                            .query(Integer.class)
                            .single())
                    .isOne();
        } finally {
            owner.jdbc()
                    .sql("DELETE FROM security_events WHERE type = 'ZZ_DATA05'")
                    .update();
            owner.jdbc().sql("DELETE FROM users WHERE username = 'zzdata05'").update();
        }
    }

    private int waitingForTheLock() {
        return owner.jdbc()
                .sql("SELECT count(*) FROM pg_locks WHERE locktype = 'advisory' AND NOT granted")
                .query(Integer.class)
                .single();
    }

    private int roleSettings() {
        return owner.jdbc()
                .sql("SELECT count(*) FROM pg_db_role_setting WHERE setrole = 'seal_app'::regrole")
                .query(Integer.class)
                .single();
    }
}

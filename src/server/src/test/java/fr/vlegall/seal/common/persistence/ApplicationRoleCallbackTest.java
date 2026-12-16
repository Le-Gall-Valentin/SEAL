package fr.vlegall.seal.common.persistence;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.lang.reflect.Proxy;
import java.sql.Connection;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.ArrayList;
import java.util.List;
import org.flywaydb.core.api.callback.Context;
import org.flywaydb.core.api.callback.Event;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.postgresql.PGConnection;
import org.springframework.boot.jdbc.autoconfigure.JdbcConnectionDetails;

@DisplayName("DATA-05 : mot de passe du rôle limité, posé après chaque migration")
class ApplicationRoleCallbackTest {

    @Test
    @DisplayName("DATA-05 : seul l'événement de fin de migration est traité")
    void data05OnlyAfterMigrate() {
        ApplicationRoleCallback callback = callback("seal_app", "secret");

        assertThat(callback.supports(Event.AFTER_MIGRATE, null)).isTrue();
        assertThat(callback.supports(Event.BEFORE_MIGRATE, null)).isFalse();
        assertThat(callback.supports(Event.AFTER_EACH_MIGRATE, null)).isFalse();
    }

    @Test
    @DisplayName("SEC-21 : un échec en base ne remonte ni le message ni la cause du pilote, seulement l'état SQL")
    void sec21FailureKeepsOnlyTheSqlState() {
        String password = "secret-qui-ne-doit-pas-sortir";
        Connection failing = (Connection) Proxy.newProxyInstance(
                getClass().getClassLoader(), new Class<?>[] {Connection.class}, (proxy, method, args) -> {
                    throw new SQLException("ALTER ROLE seal_app PASSWORD '" + password + "'", "42501");
                });
        Context context = (Context) Proxy.newProxyInstance(
                getClass().getClassLoader(),
                new Class<?>[] {Context.class},
                (proxy, method, args) -> method.getName().equals("getConnection") ? failing : null);

        assertThatThrownBy(() -> callback("seal_app", password).handle(Event.AFTER_MIGRATE, context))
                .isInstanceOf(IllegalStateException.class)
                .hasNoCause()
                .hasMessageContaining("42501")
                .hasMessageNotContaining(password);
    }

    @Test
    @DisplayName("DATA-05, SEC-22 : sans SEAL_DB_APP_PASSWORD, le démarrage échoue (échec fermé)")
    void data05BlankPasswordFailsClosed() {
        assertThatThrownBy(() -> callback("seal_app", " ").handle(Event.AFTER_MIGRATE, null))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("SEAL_DB_APP_PASSWORD");
    }

    @Test
    @DisplayName("DATA-05 : si la source de données ne se connecte pas sous seal_app, le démarrage échoue avant toute"
            + " requête")
    void data05OtherDataSourceUserFailsClosed() {
        assertThatThrownBy(() -> callback("seal", "secret").handle(Event.AFTER_MIGRATE, null))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("seal_app");
    }

    @Test
    @DisplayName("DATA-05 : délai borné, puis verrou, avant toute modification du rôle ; le mot de passe en dernier")
    void data05LocksBeforeChangingTheRole() {
        List<String> executed = new ArrayList<>();
        callback("seal_app", "secret").handle(Event.AFTER_MIGRATE, context(recording(executed, false)));

        assertThat(executed).hasSize(6);
        assertThat(executed.get(0)).startsWith("SET LOCAL lock_timeout");
        assertThat(executed.get(1)).startsWith("SELECT pg_advisory_xact_lock(" + ApplicationRoleCallback.LOCK_KEY);
        assertThat(executed.get(2)).contains("pg_auth_members");
        assertThat(executed.get(3)).startsWith("ALTER ROLE seal_app LOGIN");
        assertThat(executed.get(4)).contains("RESET ALL");
        assertThat(executed.get(5)).isEqualTo("PASSWORD seal_app");
    }

    @Test
    @DisplayName("DATA-05 : hors d'une transaction de Flyway, le verrou ne tiendrait pas : le démarrage échoue")
    void data05OutsideATransactionFailsClosed() {
        List<String> executed = new ArrayList<>();
        assertThatThrownBy(() ->
                        callback("seal_app", "secret").handle(Event.AFTER_MIGRATE, context(recording(executed, true))))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("transaction");
        assertThat(executed).isEmpty();
    }

    @Test
    @DisplayName(
            "DATA-05 : une URL de base qui porte un utilisateur ou un mot de passe est refusée avant toute requête")
    void data05CredentialsInTheUrlFailClosed() {
        for (String url : List.of(
                "jdbc:postgresql://db:5432/seal?user=seal&password=x",
                "jdbc:postgresql://db:5432/seal?sslmode=require&USER=seal",
                "jdbc:postgresql://db:5432/seal?Password=x")) {
            assertThatThrownBy(() -> callback("seal_app", "secret", url).handle(Event.AFTER_MIGRATE, null))
                    .as(url)
                    .isInstanceOf(IllegalStateException.class)
                    .hasMessageContaining("URL");
        }
    }

    /** Une connexion qui enregistre ses requêtes ; seal_app n'est membre d'aucun rôle. */
    private static Connection recording(List<String> executed, boolean autoCommit) {
        ClassLoader loader = ApplicationRoleCallbackTest.class.getClassLoader();
        ResultSet noMembership = (ResultSet) Proxy.newProxyInstance(
                loader, new Class<?>[] {ResultSet.class}, (proxy, method, args) -> switch (method.getName()) {
                    case "next" -> true;
                    case "getBoolean", "wasNull" -> false;
                    default -> null;
                });
        Statement statement = (Statement) Proxy.newProxyInstance(
                loader, new Class<?>[] {Statement.class}, (proxy, method, args) -> switch (method.getName()) {
                    case "execute" -> {
                        executed.add((String) args[0]);
                        yield false;
                    }
                    case "executeQuery" -> {
                        executed.add((String) args[0]);
                        yield noMembership;
                    }
                    default -> null;
                });
        PGConnection driver = (PGConnection) Proxy.newProxyInstance(
                loader, new Class<?>[] {PGConnection.class}, (proxy, method, args) -> {
                    if (method.getName().equals("alterUserPassword")) {
                        executed.add("PASSWORD " + args[0]);
                    }
                    return null;
                });
        return (Connection) Proxy.newProxyInstance(
                loader, new Class<?>[] {Connection.class}, (proxy, method, args) -> switch (method.getName()) {
                    case "getAutoCommit" -> autoCommit;
                    case "createStatement" -> statement;
                    case "unwrap" -> driver;
                    default -> null;
                });
    }

    private static Context context(Connection connection) {
        return (Context) Proxy.newProxyInstance(
                ApplicationRoleCallbackTest.class.getClassLoader(),
                new Class<?>[] {Context.class},
                (proxy, method, args) -> method.getName().equals("getConnection") ? connection : null);
    }

    private static ApplicationRoleCallback callback(String username, String password) {
        return callback(username, password, "jdbc:postgresql://localhost/seal");
    }

    private static ApplicationRoleCallback callback(String username, String password, String url) {
        return new ApplicationRoleCallback(new JdbcConnectionDetails() {
            @Override
            public String getUsername() {
                return username;
            }

            @Override
            public String getPassword() {
                return password;
            }

            @Override
            public String getJdbcUrl() {
                return url;
            }
        });
    }
}

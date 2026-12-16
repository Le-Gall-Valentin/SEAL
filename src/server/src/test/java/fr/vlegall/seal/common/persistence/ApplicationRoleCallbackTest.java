package fr.vlegall.seal.common.persistence;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.lang.reflect.Proxy;
import java.sql.Connection;
import java.sql.SQLException;
import org.flywaydb.core.api.callback.Context;
import org.flywaydb.core.api.callback.Event;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

@DisplayName("DATA-05 : mot de passe du rôle limité, posé après chaque migration")
class ApplicationRoleCallbackTest {

    @Test
    @DisplayName("DATA-05 : seul l'événement de fin de migration est traité")
    void data05OnlyAfterMigrate() {
        ApplicationRoleCallback callback = new ApplicationRoleCallback("secret");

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

        assertThatThrownBy(() -> new ApplicationRoleCallback(password).handle(Event.AFTER_MIGRATE, context))
                .isInstanceOf(IllegalStateException.class)
                .hasNoCause()
                .hasMessageContaining("42501")
                .hasMessageNotContaining(password);
    }

    @Test
    @DisplayName("DATA-05, SEC-22 : sans SEAL_DB_APP_PASSWORD, le démarrage échoue (échec fermé)")
    void data05BlankPasswordFailsClosed() {
        assertThatThrownBy(() -> new ApplicationRoleCallback(" ").handle(Event.AFTER_MIGRATE, null))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("SEAL_DB_APP_PASSWORD");
    }
}

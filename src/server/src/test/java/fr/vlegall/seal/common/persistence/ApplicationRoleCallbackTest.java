package fr.vlegall.seal.common.persistence;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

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
    @DisplayName("DATA-05, SEC-22 : sans SEAL_DB_APP_PASSWORD, le démarrage échoue (échec fermé)")
    void data05BlankPasswordFailsClosed() {
        assertThatThrownBy(() -> new ApplicationRoleCallback(" ").handle(Event.AFTER_MIGRATE, null))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("SEAL_DB_APP_PASSWORD");
    }
}

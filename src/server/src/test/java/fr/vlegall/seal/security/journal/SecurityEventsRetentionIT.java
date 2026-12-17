package fr.vlegall.seal.security.journal;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import fr.vlegall.seal.TestcontainersConfiguration;
import fr.vlegall.seal.common.retention.DailyPurge;
import fr.vlegall.seal.support.SealIntegrationTest;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.core.NestedExceptionUtils;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * DATA-06, ADR 0058 (décision 4) : le journal de sécurité est conservé 90 jours. L'application, sous {@code seal_app},
 * ne peut le purger que par {@code purge_security_events}, qui refuse d'effacer un événement de moins de 90 jours.
 */
@SealIntegrationTest
class SecurityEventsRetentionIT {

    private static final String TYPE = "ZZ_DATA06";

    @Autowired
    private JdbcClient jdbc;

    @Autowired
    private TestcontainersConfiguration.OwnerJdbc owner;

    @Autowired
    private List<DailyPurge> purges;

    @Autowired
    private Clock clock;

    @AfterEach
    void cleanUp() {
        owner.jdbc()
                .sql("DELETE FROM security_events WHERE type = ?")
                .param(TYPE)
                .update();
    }

    private void eventAgedOf(Duration age) {
        jdbc.sql("INSERT INTO security_events (type, details, created_at) VALUES (?, CAST(? AS jsonb), ?)")
                .param(TYPE)
                .param("{\"age\":\"" + age + "\"}")
                .param(OffsetDateTime.ofInstant(clock.instant().minus(age), ZoneOffset.UTC))
                .update();
    }

    private List<String> remainingAges() {
        return jdbc.sql("SELECT details->>'age' FROM security_events WHERE type = ? ORDER BY created_at")
                .param(TYPE)
                .query(String.class)
                .list();
    }

    private DailyPurge journalPurge() {
        return purges.stream()
                .filter(purge -> purge.name().equals("security_events"))
                .findFirst()
                .orElseThrow();
    }

    @Test
    @DisplayName("DATA-06 : la purge quotidienne efface les événements de plus de 90 jours, pas les autres")
    void data06DailyPurgeErasesEventsOlderThanNinetyDays() {
        eventAgedOf(Duration.ofDays(91));
        eventAgedOf(Duration.ofDays(89));

        journalPurge().purge(clock.instant());

        assertThat(remainingAges()).containsExactly(Duration.ofDays(89).toString());
    }

    @Test
    @DisplayName("DATA-06, ADR 0058 (décision 4) : seal_app ne peut pas faire purger un événement de moins de 90 jours")
    void data06LimitedRoleCannotPurgeRecentEvents() {
        eventAgedOf(Duration.ofDays(31));
        Instant tooRecent = clock.instant().minus(Duration.ofDays(30));

        assertThatThrownBy(() -> jdbc.sql("SELECT purge_security_events(?)")
                        .param(OffsetDateTime.ofInstant(tooRecent, ZoneOffset.UTC))
                        .query(Long.class)
                        .single())
                .isInstanceOf(DataAccessException.class)
                .extracting(NestedExceptionUtils::getMostSpecificCause)
                .extracting(Throwable::getMessage)
                .asString()
                .contains("conservé 90 jours");
        assertThatThrownBy(() -> jdbc.sql("SELECT purge_security_events(NULL)")
                        .query(Long.class)
                        .single())
                .isInstanceOf(DataAccessException.class);
        assertThat(remainingAges()).containsExactly(Duration.ofDays(31).toString());
    }

    @Test
    @DisplayName("DATA-06, ADR 0058 (décision 4) : la fonction de purge appartient au propriétaire, chemin de recherche"
            + " fixé, et seul seal_app peut l'exécuter")
    void data06PurgeFunctionIsOwnedAndPinned() {
        var function = owner.jdbc()
                .sql("SELECT pg_get_userbyid(proowner) AS owner, prosecdef, array_to_string(proconfig, ';') AS config,"
                        + " has_function_privilege('seal_app', oid, 'EXECUTE') AS app,"
                        + " has_function_privilege('public', oid, 'EXECUTE') AS everyone"
                        + " FROM pg_proc WHERE proname = 'purge_security_events'")
                .query()
                .singleRow();

        assertThat(function.get("owner")).isNotEqualTo("seal_app");
        assertThat(function.get("prosecdef")).isEqualTo(true);
        assertThat(function.get("config")).isEqualTo("search_path=pg_catalog, pg_temp");
        assertThat(function.get("app")).isEqualTo(true);
        assertThat(function.get("everyone")).isEqualTo(false);
    }
}

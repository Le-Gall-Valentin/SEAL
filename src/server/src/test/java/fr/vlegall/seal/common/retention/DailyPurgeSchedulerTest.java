package fr.vlegall.seal.common.retention;

import static org.assertj.core.api.Assertions.assertThat;

import fr.vlegall.seal.support.MutableClock;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.scheduling.annotation.Scheduled;

class DailyPurgeSchedulerTest {

    private static final Instant NOW = Instant.parse("2026-12-17T03:00:00Z");

    /** Purge témoin : note l'instant reçu, ou échoue. */
    private record Probe(String name, boolean fails, List<String> calls) implements DailyPurge {
        @Override
        public long purge(Instant now) {
            calls.add(name + "@" + now);
            if (fails) {
                throw new IllegalStateException("base indisponible");
            }
            return 3;
        }
    }

    @Test
    @DisplayName("DATA-06, ADR 0058 (décision 6) : chaque purge reçoit l'instant de l'horloge injectée")
    void data06EachPurgeReceivesTheInjectedClockInstant() {
        List<String> calls = new ArrayList<>();
        DailyPurgeScheduler scheduler = new DailyPurgeScheduler(
                List.of(new Probe("a", false, calls), new Probe("b", false, calls)), MutableClock.fixedAt(NOW));

        scheduler.runAll();

        assertThat(calls).containsExactly("a@" + NOW, "b@" + NOW);
    }

    @Test
    @DisplayName("DATA-06, ADR 0058 (décision 6) : une purge en échec n'empêche pas les suivantes")
    void data06AFailingPurgeDoesNotStopTheOthers() {
        List<String> calls = new ArrayList<>();
        DailyPurgeScheduler scheduler = new DailyPurgeScheduler(
                List.of(new Probe("a", true, calls), new Probe("b", false, calls)), MutableClock.fixedAt(NOW));

        scheduler.runAll();

        assertThat(calls).containsExactly("a@" + NOW, "b@" + NOW);
    }

    @Test
    @DisplayName("DATA-06, ADR 0058 (décision 6) : toutes les 24 heures, la première fois 5 minutes après le démarrage")
    void data06RunsEveryDayFirstAfterFiveMinutes() throws NoSuchMethodException {
        Scheduled scheduled = DailyPurgeScheduler.class.getMethod("runAll").getAnnotation(Scheduled.class);

        assertThat(Duration.parse(scheduled.fixedDelayString())).isEqualTo(Duration.ofHours(24));
        // Réglable pour les tests d'intégration, qui partagent l'horloge ; 5 minutes par défaut.
        assertThat(scheduled.initialDelayString()).isEqualTo("${seal.retention.first-purge-delay:PT5M}");
    }
}

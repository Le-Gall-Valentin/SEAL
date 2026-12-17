package fr.vlegall.seal.common.retention;

import java.time.Clock;
import java.time.Instant;
import java.util.List;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/**
 * DATA-06, ADR 0058 (décision 6) : lance chaque purge quotidienne, toutes les 24 heures et la première fois 5 minutes
 * après le démarrage, pour qu'elle tourne aussi pendant une démonstration. Une purge en échec est journalisée, sans
 * autre détail que son nom et le type de l'erreur (SEC-21), et n'empêche pas les suivantes.
 */
@Component
public class DailyPurgeScheduler {

    private static final Logger LOG = LoggerFactory.getLogger(DailyPurgeScheduler.class);

    private final List<DailyPurge> purges;
    private final Clock clock;

    public DailyPurgeScheduler(List<DailyPurge> purges, Clock clock) {
        this.purges = List.copyOf(purges);
        this.clock = clock;
    }

    @Scheduled(fixedDelayString = DataRetention.PURGE_PERIOD, initialDelayString = DataRetention.FIRST_PURGE_DELAY)
    public void runAll() {
        Instant now = clock.instant();
        for (DailyPurge purge : purges) {
            try {
                long deleted = purge.purge(now);
                LOG.info("DATA-06 : purge de {} : {} ligne(s) supprimée(s)", purge.name(), deleted);
            } catch (RuntimeException e) {
                LOG.warn(
                        "DATA-06 : purge de {} en échec ({})",
                        purge.name(),
                        e.getClass().getSimpleName());
            }
        }
    }
}

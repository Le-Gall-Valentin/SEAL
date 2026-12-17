package fr.vlegall.seal.security.journal;

import fr.vlegall.seal.common.retention.DailyPurge;
import fr.vlegall.seal.common.retention.DataRetention;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/**
 * DATA-06, ADR 0058 (décision 4) : purge quotidienne du journal de sécurité, conservé 90 jours. Elle passe par
 * {@code purge_security_events} (V17), seule suppression permise à {@code seal_app}, qui refuse un seuil plus récent.
 */
@Component
class SecurityEventsPurge implements DailyPurge {

    private final JdbcClient jdbc;

    SecurityEventsPurge(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    @Override
    public String name() {
        return "security_events";
    }

    @Override
    public long purge(Instant now) {
        return jdbc.sql("SELECT purge_security_events(:cutoff)")
                .param("cutoff", OffsetDateTime.ofInstant(now.minus(DataRetention.SECURITY_EVENTS), ZoneOffset.UTC))
                .query(Long.class)
                .single();
    }
}

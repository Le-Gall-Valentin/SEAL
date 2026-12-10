package fr.vlegall.seal.authentication.application.handler;

import static org.assertj.core.api.Assertions.assertThat;

import fr.vlegall.seal.authentication.domain.port.out.RevokedLineageRepository;
import fr.vlegall.seal.common.SealProperties;
import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.support.MutableClock;
import java.net.URI;
import java.nio.file.Path;
import java.time.Duration;
import java.time.Instant;
import java.util.HashMap;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/** AUTH-54, AUTH-52, ADR 0055 : lignées de sessions révoquées, bornées par la durée absolue d'une session. */
class SessionLineagesHandlerTest {

    private static final Instant NOW = Instant.parse("2026-12-10T12:00:00Z");

    /** Lignée → (compte, date d'inscription), comme la table. */
    private final Map<UUID, Map.Entry<UserId, Instant>> rows = new HashMap<>();

    private final RevokedLineageRepository lineages = new RevokedLineageRepository() {
        @Override
        public boolean contains(UserId user, UUID lineage) {
            Map.Entry<UserId, Instant> row = rows.get(lineage);
            return row != null && row.getKey().equals(user);
        }

        @Override
        public void save(UserId user, Set<UUID> revoked, Instant now) {
            revoked.forEach(lineage -> rows.putIfAbsent(lineage, Map.entry(user, now)));
        }

        @Override
        public void purgeBefore(Instant limit) {
            rows.values().removeIf(row -> row.getValue().isBefore(limit));
        }
    };

    private final MutableClock clock = MutableClock.fixedAt(NOW);
    private final SessionLineagesHandler handler = new SessionLineagesHandler(
            lineages,
            clock,
            new SealProperties(
                    URI.create("https://localhost:8443"),
                    new SealProperties.Security(Duration.ofMinutes(5)),
                    new SealProperties.Session(Duration.ofHours(12), Duration.ofMinutes(10)),
                    new SealProperties.Mail("SEAL <noreply@seal.localhost>"),
                    new SealProperties.Ws(Duration.ofSeconds(10)),
                    Path.of("data")));

    private final UserId user = new UserId(UUID.randomUUID());

    @Test
    @DisplayName("AUTH-54 : une lignée révoquée l'est pour son compte seulement")
    void auth54RevokedForItsAccountOnly() {
        UUID lineage = UUID.randomUUID();

        handler.revoke(user, Set.of(lineage));

        assertThat(handler.isRevoked(user, lineage)).isTrue();
        assertThat(handler.isRevoked(user, UUID.randomUUID())).isFalse();
        assertThat(handler.isRevoked(new UserId(UUID.randomUUID()), lineage)).isFalse();
    }

    @Test
    @DisplayName("AUTH-52 : chaque inscription purge les lignées de plus de 12 heures, et garde les plus récentes")
    void auth52PurgesLineagesOlderThanTheAbsoluteTimeout() {
        UUID old = UUID.randomUUID();
        UUID recent = UUID.randomUUID();
        handler.revoke(user, Set.of(old));
        clock.advance(Duration.ofHours(1));
        handler.revoke(user, Set.of(recent));
        clock.advance(Duration.ofHours(11).plusSeconds(1));

        handler.revoke(user, Set.of());

        assertThat(handler.isRevoked(user, old)).isFalse();
        assertThat(handler.isRevoked(user, recent)).isTrue();
    }
}

package fr.vlegall.seal.mfa.domain.model;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Duration;
import java.time.Instant;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class StoredTotpTest {

    private static final byte[] SEALED = {1, 2, 3};
    private static final UUID LINEAGE = UUID.fromString("0190a0b0-0000-7000-8000-000000000001");
    private static final Instant SETUP = Instant.parse("2026-12-10T12:00:00Z");
    private static final Duration LIFETIME = Duration.ofMinutes(10);

    private static StoredTotp pending() {
        return new StoredTotp(SEALED, false, LINEAGE, SETUP);
    }

    @Test
    @DisplayName("AUTH-44, ADR 0055 (décision 14) : activable par la session du setup jusqu'à 10 minutes exclues")
    void auth44ActivatableBySetupSessionWithinLifetime() {
        assertThat(pending().activatableBy(LINEAGE, SETUP, LIFETIME)).isTrue();
        assertThat(pending().activatableBy(LINEAGE, SETUP.plus(LIFETIME).minusNanos(1), LIFETIME))
                .isTrue();
        assertThat(pending().activatableBy(LINEAGE, SETUP.plus(LIFETIME), LIFETIME))
                .isFalse();
    }

    @Test
    @DisplayName("AUTH-44, ADR 0055 (décision 14) : ni une autre session, ni un secret actif, ni un secret sans lignée")
    void auth44NotActivatableOtherwise() {
        assertThat(pending().activatableBy(UUID.randomUUID(), SETUP, LIFETIME)).isFalse();
        assertThat(new StoredTotp(SEALED, true, LINEAGE, SETUP).activatableBy(LINEAGE, SETUP, LIFETIME))
                .isFalse();
        assertThat(new StoredTotp(SEALED, false, null, null).activatableBy(LINEAGE, SETUP, LIFETIME))
                .isFalse();
        assertThat(new StoredTotp(SEALED, false, LINEAGE, null).activatableBy(LINEAGE, SETUP, LIFETIME))
                .isFalse();
    }
}

package fr.vlegall.seal.mfa.domain.model;

import java.time.Duration;
import java.time.Instant;
import java.util.Objects;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * AUTH-40, AUTH-41 : secret TOTP enregistré d'un compte, chiffré par la clé serveur ; {@code enabled} faux tant que
 * l'activation n'est pas confirmée par un code (AUTH-44). Un secret en attente porte la lignée de la session de son
 * {@code setup} et son heure (ADR 0055, décision 14), absentes d'un secret actif.
 */
public record StoredTotp(
        byte[] sealedSecret,
        boolean enabled,
        @Nullable UUID pendingLineage,
        @Nullable Instant pendingAt) {

    public StoredTotp {
        Objects.requireNonNull(sealedSecret, "sealedSecret");
        sealedSecret = sealedSecret.clone();
    }

    @Override
    public byte[] sealedSecret() {
        return sealedSecret.clone();
    }

    /**
     * ADR 0055, décision 14 : le secret en attente n'est activable que par la session de son {@code setup}, moins de
     * {@code lifetime} après lui. Un secret sans lignée (écrit avant la migration V11) ne l'est jamais.
     */
    public boolean activatableBy(UUID lineage, Instant now, Duration lifetime) {
        return !enabled
                && pendingLineage != null
                && pendingAt != null
                && pendingLineage.equals(lineage)
                && now.isBefore(pendingAt.plus(lifetime));
    }
}

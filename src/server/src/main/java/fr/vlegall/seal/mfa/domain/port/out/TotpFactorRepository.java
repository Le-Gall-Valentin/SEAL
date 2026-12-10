package fr.vlegall.seal.mfa.domain.port.out;

import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.mfa.domain.model.StoredTotp;
import java.time.Instant;
import java.util.Optional;
import java.util.UUID;

/** {@code totp_factors} : un secret par compte, en attente ou actif (AUTH-40 à AUTH-42). */
public interface TotpFactorRepository {

    /** Le secret du compte, verrouillé jusqu'à la fin de la transaction : les vérifications d'un compte se suivent. */
    Optional<StoredTotp> lock(UserId user);

    /** Date d'activation du TOTP actif du compte, vide sans TOTP actif ; sans verrou, relue à chaque requête (AUTH-24). */
    Optional<Instant> enabledAt(UserId user);

    /**
     * Enregistre ou remplace le secret en attente, lié à la lignée {@code lineage} de la session du {@code setup} et à
     * l'heure {@code now} (ADR 0055, décision 14) ; faux si le TOTP est déjà actif.
     */
    boolean savePending(UserId user, byte[] sealedSecret, UUID lineage, Instant now);

    /**
     * AUTH-44 : active le secret en attente {@code sealedSecret}, avec {@code step} comme dernier pas accepté ; faux s'il
     * n'est plus en attente ou a été remplacé.
     */
    boolean enable(UserId user, byte[] sealedSecret, long step, Instant now);

    /** AUTH-42 : retient {@code step} comme dernier pas accepté ; faux si un pas égal ou plus récent l'a déjà été. */
    boolean acceptStep(UserId user, long step);

    /** Efface le secret du compte. */
    void forget(UserId user);
}

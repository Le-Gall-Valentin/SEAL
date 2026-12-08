package fr.vlegall.seal.keys.application.port.in;

import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.keys.domain.model.RecoveryKeyRegeneration;
import fr.vlegall.seal.keys.domain.model.Vault;

/**
 * KEY-35, ADR 0054 (décision 2) : régénération de la clé de récupération, en mode sudo. Le client a tiré une nouvelle
 * RK et une nouvelle VDK et rechiffré le trousseau ; le serveur n'écrit que la version suivante du coffre, opaque, et la
 * date de la nouvelle RK.
 */
public interface RegenerateRecoveryKeyUseCase {

    /** @throws fr.vlegall.seal.common.SealException {@code REAUTH_REQUIRED} hors du mode sudo, avant toute lecture */
    RecoveryKeyRegeneration regenerate(UserId user, Vault vault);
}

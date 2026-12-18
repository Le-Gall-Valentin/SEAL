package fr.vlegall.seal.keys.application.port.in;

import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.keys.domain.model.SubkeyKem;
import fr.vlegall.seal.keys.domain.model.SubkeyPublication;
import java.time.Instant;

/** KEY-05 : publication d'une sous-clé de chiffrement, liée au certificat courant par une signature d'IK. */
public interface PublishSubkeyUseCase {

    /** Une {@code ekPublic} d'une autre taille que celle de {@code kem} est hors limites (ADR 0025, point 7 ; MSG-50). */
    SubkeyPublication publish(
            UserId user,
            byte[] certSerial,
            byte[] ekId,
            SubkeyKem kem,
            byte[] ekPublic,
            Instant createdAt,
            Instant expiresAt,
            byte[] signature);
}

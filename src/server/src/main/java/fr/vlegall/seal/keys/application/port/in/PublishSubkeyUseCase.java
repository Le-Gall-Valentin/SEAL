package fr.vlegall.seal.keys.application.port.in;

import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.keys.domain.model.SubkeyPublication;
import java.time.Instant;

/** KEY-05 : publication d'une sous-clé de chiffrement, liée au certificat courant par une signature d'IK. */
public interface PublishSubkeyUseCase {

    /**
     * {@code kem} est l'un des mécanismes connus, validé par la requête (ADR 0025, point 7 ; MSG-50) ; une {@code
     * ekPublic} d'une autre taille que la sienne est hors limites.
     */
    SubkeyPublication publish(
            UserId user,
            byte[] certSerial,
            byte[] ekId,
            String kem,
            byte[] ekPublic,
            Instant createdAt,
            Instant expiresAt,
            byte[] signature);
}

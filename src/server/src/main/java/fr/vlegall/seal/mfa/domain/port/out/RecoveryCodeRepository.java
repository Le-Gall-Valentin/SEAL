package fr.vlegall.seal.mfa.domain.port.out;

import fr.vlegall.seal.common.UserId;
import java.time.Instant;
import java.util.List;

/** {@code recovery_codes} : hachés SHA-256 des codes de secours (AUTH-43). */
public interface RecoveryCodeRepository {

    /** Enregistre ces codes à la place de tous ceux du compte. */
    void renew(UserId user, List<byte[]> hashes);

    /** Marque le code utilisé ; faux s'il n'existe pas ou l'a déjà été. */
    boolean consume(UserId user, byte[] hash, Instant now);

    /** Nombre de codes du compte non encore utilisés (ADR 0055, décision 14). */
    int unused(UserId user);

    /** Efface tous les codes du compte. */
    void forgetAll(UserId user);
}

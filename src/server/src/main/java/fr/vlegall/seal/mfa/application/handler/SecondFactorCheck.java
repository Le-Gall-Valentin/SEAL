package fr.vlegall.seal.mfa.application.handler;

import fr.vlegall.seal.common.ApplicationService;
import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.crypto.RecoveryCodes;
import fr.vlegall.seal.crypto.Totp;
import fr.vlegall.seal.mfa.domain.model.StoredTotp;
import fr.vlegall.seal.mfa.domain.port.out.RecoveryCodeRepository;
import fr.vlegall.seal.mfa.domain.port.out.SecretSealer;
import fr.vlegall.seal.mfa.domain.port.out.TotpFactorRepository;
import java.time.Clock;
import java.util.Optional;
import java.util.OptionalLong;

/**
 * AUTH-42, AUTH-43 : vérifie un code TOTP ou de secours d'un compte au TOTP actif, dans la transaction de l'appelant,
 * qui a verrouillé le secret. Un pas déjà accepté et un code de secours déjà utilisé sont refusés, par une écriture
 * conditionnelle qui ne réussit qu'une fois. La limite TOTP (15.2) est prise avant, par la couche web, hors transaction
 * (ADR 0013).
 */
@ApplicationService
public class SecondFactorCheck {

    private final TotpFactorRepository factors;
    private final RecoveryCodeRepository recoveryCodes;
    private final SecretSealer sealer;
    private final Clock clock;

    public SecondFactorCheck(
            TotpFactorRepository factors, RecoveryCodeRepository recoveryCodes, SecretSealer sealer, Clock clock) {
        this.factors = factors;
        this.recoveryCodes = recoveryCodes;
        this.sealer = sealer;
        this.clock = clock;
    }

    /** @param factor secret actif du compte, verrouillé par l'appelant */
    boolean accepts(UserId user, StoredTotp factor, String code) {
        Optional<byte[]> recoveryHash = RecoveryCodes.hash(code);
        if (recoveryHash.isPresent()) {
            return recoveryCodes.consume(user, recoveryHash.get(), clock.instant());
        }
        return acceptsTotp(user, factor, code);
    }

    /** Code TOTP seulement : une saisie qui n'a pas la forme d'un code TOTP est refusée. */
    boolean acceptsTotp(UserId user, StoredTotp factor, String code) {
        Optional<byte[]> secret = sealer.open(user, factor.sealedSecret());
        if (secret.isEmpty()) {
            return false;
        }
        OptionalLong step = Totp.matchingStep(secret.get(), code, clock.instant());
        return step.isPresent() && factors.acceptStep(user, step.getAsLong());
    }
}

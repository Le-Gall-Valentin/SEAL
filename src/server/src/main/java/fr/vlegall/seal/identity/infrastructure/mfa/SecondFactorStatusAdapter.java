package fr.vlegall.seal.identity.infrastructure.mfa;

import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.identity.domain.model.SecondFactorStatus;
import fr.vlegall.seal.identity.domain.port.out.SecondFactorStatusPort;
import fr.vlegall.seal.mfa.application.port.in.TotpStatusQuery;
import org.springframework.stereotype.Component;

/** Demande l'état du second facteur au contexte {@code mfa}, par son port d'entrée (ADR 0008, règle 7). */
@Component
public class SecondFactorStatusAdapter implements SecondFactorStatusPort {

    private final TotpStatusQuery status;

    public SecondFactorStatusAdapter(TotpStatusQuery status) {
        this.status = status;
    }

    @Override
    public SecondFactorStatus status(UserId user) {
        return new SecondFactorStatus(status.totpEnabled(user), status.recoveryCodesLeft(user));
    }
}

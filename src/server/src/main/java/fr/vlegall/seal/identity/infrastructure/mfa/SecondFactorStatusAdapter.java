package fr.vlegall.seal.identity.infrastructure.mfa;

import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.identity.domain.port.out.SecondFactorStatusPort;
import fr.vlegall.seal.mfa.application.port.in.TotpStatusQuery;
import org.springframework.stereotype.Component;

/** Demande l'état du TOTP au contexte {@code mfa}, par son port d'entrée (ADR 0008, règle 7). */
@Component
public class SecondFactorStatusAdapter implements SecondFactorStatusPort {

    private final TotpStatusQuery status;

    public SecondFactorStatusAdapter(TotpStatusQuery status) {
        this.status = status;
    }

    @Override
    public boolean totpEnabled(UserId user) {
        return status.totpEnabled(user);
    }
}

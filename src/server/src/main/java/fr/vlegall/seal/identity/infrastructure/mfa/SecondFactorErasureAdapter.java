package fr.vlegall.seal.identity.infrastructure.mfa;

import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.identity.domain.port.out.AccountErasurePort;
import fr.vlegall.seal.mfa.application.port.in.EraseSecondFactorUseCase;
import org.springframework.stereotype.Component;

/** ACC-07 : demande l'effacement au contexte {@code mfa}, par son port d'entrée (ADR 0008, règle 7). */
@Component
public class SecondFactorErasureAdapter implements AccountErasurePort {

    private final EraseSecondFactorUseCase erasure;

    public SecondFactorErasureAdapter(EraseSecondFactorUseCase erasure) {
        this.erasure = erasure;
    }

    @Override
    public void wipe(UserId user) {
        erasure.wipe(user);
    }
}

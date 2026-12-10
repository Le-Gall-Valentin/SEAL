package fr.vlegall.seal.identity.infrastructure.keys;

import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.identity.domain.port.out.AccountErasurePort;
import fr.vlegall.seal.keys.application.port.in.EraseKeysUseCase;
import org.springframework.stereotype.Component;

/** ACC-07 : demande l'effacement au contexte {@code keys}, par son port d'entrée (ADR 0008, règle 7). */
@Component
public class KeysErasureAdapter implements AccountErasurePort {

    private final EraseKeysUseCase erasure;

    public KeysErasureAdapter(EraseKeysUseCase erasure) {
        this.erasure = erasure;
    }

    @Override
    public void wipe(UserId user) {
        erasure.wipe(user);
    }
}

package fr.vlegall.seal.identity.infrastructure.friends;

import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.friends.application.port.in.EraseFriendsUseCase;
import fr.vlegall.seal.identity.domain.port.out.AccountErasurePort;
import org.springframework.stereotype.Component;

/** ACC-07 : demande l'effacement au contexte {@code friends}, par son port d'entrée (ADR 0008, règle 7). */
@Component
public class FriendsErasureAdapter implements AccountErasurePort {

    private final EraseFriendsUseCase erasure;

    public FriendsErasureAdapter(EraseFriendsUseCase erasure) {
        this.erasure = erasure;
    }

    @Override
    public void wipe(UserId user) {
        erasure.wipe(user);
    }
}

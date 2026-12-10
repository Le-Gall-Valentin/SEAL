package fr.vlegall.seal.identity.infrastructure.authentication;

import fr.vlegall.seal.authentication.application.port.in.EraseCredentialsUseCase;
import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.identity.domain.port.out.AccountErasurePort;
import org.springframework.stereotype.Component;

/** ACC-07 : demande l'effacement au contexte {@code authentication}, par son port d'entrée (ADR 0008, règle 7). */
@Component
public class CredentialsErasureAdapter implements AccountErasurePort {

    private final EraseCredentialsUseCase erasure;

    public CredentialsErasureAdapter(EraseCredentialsUseCase erasure) {
        this.erasure = erasure;
    }

    @Override
    public void wipe(UserId user) {
        erasure.wipe(user);
    }
}

package fr.vlegall.seal.authentication.infrastructure.mfa;

import fr.vlegall.seal.authentication.domain.port.out.SecondFactorPort;
import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.mfa.application.port.in.VerifySecondFactorUseCase;
import org.springframework.stereotype.Component;

/** Demande la vérification d'un code TOTP au contexte {@code mfa}, par son port d'entrée (ADR 0008, règle 7). */
@Component
public class SecondFactorAdapter implements SecondFactorPort {

    private final VerifySecondFactorUseCase secondFactor;

    public SecondFactorAdapter(VerifySecondFactorUseCase secondFactor) {
        this.secondFactor = secondFactor;
    }

    @Override
    public boolean verifyTotp(UserId user, String code) {
        return secondFactor.verifyTotp(user, code);
    }
}

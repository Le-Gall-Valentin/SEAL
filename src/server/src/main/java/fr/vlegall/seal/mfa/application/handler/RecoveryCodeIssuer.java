package fr.vlegall.seal.mfa.application.handler;

import fr.vlegall.seal.common.ApplicationService;
import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.crypto.RecoveryCodes;
import fr.vlegall.seal.mfa.domain.port.out.RecoveryCodeRepository;
import java.util.List;

/** AUTH-43 : tire 10 codes de secours, enregistre leurs hachés à la place des anciens et rend les codes en clair. */
@ApplicationService
public class RecoveryCodeIssuer {

    private final RecoveryCodeRepository recoveryCodes;

    public RecoveryCodeIssuer(RecoveryCodeRepository recoveryCodes) {
        this.recoveryCodes = recoveryCodes;
    }

    List<String> issue(UserId user) {
        List<String> codes = RecoveryCodes.generate();
        recoveryCodes.renew(
                user,
                codes.stream()
                        .map(code -> RecoveryCodes.hash(code).orElseThrow())
                        .toList());
        return codes;
    }
}

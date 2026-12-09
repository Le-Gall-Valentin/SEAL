package fr.vlegall.seal.authentication.infrastructure.security;

import fr.vlegall.seal.authentication.domain.port.out.SudoModePort;
import fr.vlegall.seal.security.session.SudoMode;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;

/** ACC-04, AUTH-55 : mode sudo de la session de la requête en cours, jugé par {@code security} (ADR 0034). */
@Component
public class AuthenticationSudoModeAdapter implements SudoModePort {

    private final SudoMode sudo;

    public AuthenticationSudoModeAdapter(SudoMode sudo) {
        this.sudo = sudo;
    }

    @Override
    public void require() {
        sudo.require(SecurityContextHolder.getContext().getAuthentication());
    }
}

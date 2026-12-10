package fr.vlegall.seal.mfa.domain.port.out;

import fr.vlegall.seal.common.UserId;
import java.util.Optional;

/** Identifiant du compte, libellé de l'URI {@code otpauth://} (AUTH-40). */
public interface AccountNamePort {

    Optional<String> activeUsername(UserId user);
}

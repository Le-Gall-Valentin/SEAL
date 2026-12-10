package fr.vlegall.seal.mfa.application.handler;

import static org.assertj.core.api.Assertions.assertThat;

import fr.vlegall.seal.common.UserId;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/** ACC-07, ADR 0055 : la suppression du compte efface son secret TOTP et ses codes de secours. */
class MfaErasureHandlerTest {

    private final InMemoryMfa mfa = new InMemoryMfa();
    private final MfaErasureHandler handler = new MfaErasureHandler(mfa.totp, mfa.codes);

    private final UserId user = InMemoryMfa.user();
    private final byte[] secret = "12345678901234567890".getBytes(StandardCharsets.US_ASCII);

    /** TOTP actif, son pas d'activation déjà accepté, et ses 10 codes de secours. */
    private List<String> enabled() {
        byte[] sealed = mfa.sealer.seal(user, secret);
        mfa.totp.savePending(user, sealed, UUID.randomUUID(), InMemoryMfa.NOW);
        mfa.totp.enable(user, sealed, InMemoryMfa.NOW.getEpochSecond() / 30, InMemoryMfa.NOW);
        return new RecoveryCodeIssuer(mfa.codes).issue(user);
    }

    @Test
    @DisplayName("ACC-07 : le secret et les codes du compte sont effacés")
    void acc07WipesTheSecondFactor() {
        enabled();

        handler.wipe(user);

        assertThat(mfa.totp.lock(user)).isEmpty();
        assertThat(mfa.codes.unused(user)).isZero();
    }
}

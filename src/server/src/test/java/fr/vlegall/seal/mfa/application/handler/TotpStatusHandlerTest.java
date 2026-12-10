package fr.vlegall.seal.mfa.application.handler;

import static org.assertj.core.api.Assertions.assertThat;

import fr.vlegall.seal.common.UserId;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/** AUTH-44, AUTH-43, ADR 0055 (décision 14) : l’état du TOTP et les codes de secours restants. */
class TotpStatusHandlerTest {

    private final InMemoryMfa mfa = new InMemoryMfa();
    private final TotpStatusHandler handler = new TotpStatusHandler(mfa.totp, mfa.codes);

    private final UserId user = InMemoryMfa.user();
    private final byte[] secret = "12345678901234567890".getBytes(StandardCharsets.US_ASCII);

    /** Secret scellé pour {@code owner}, en attente seulement. */
    private void pending(UserId owner) {
        mfa.totp.savePending(user, mfa.sealer.seal(owner, secret), UUID.randomUUID(), InMemoryMfa.NOW);
    }

    /** TOTP actif, son pas d'activation déjà accepté, et ses 10 codes de secours. */
    private List<String> enabled() {
        byte[] sealed = mfa.sealer.seal(user, secret);
        mfa.totp.savePending(user, sealed, UUID.randomUUID(), InMemoryMfa.NOW);
        mfa.totp.enable(user, sealed, InMemoryMfa.NOW.getEpochSecond() / 30, InMemoryMfa.NOW);
        return new RecoveryCodeIssuer(mfa.codes).issue(user);
    }

    @Test
    @DisplayName("AUTH-44 : un secret en attente n'active rien ; ses codes éventuels ne comptent pas")
    void auth44PendingCountsForNothing() {
        pending(user);
        new RecoveryCodeIssuer(mfa.codes).issue(user);

        assertThat(handler.totpEnabledAt(user)).isEmpty();
        assertThat(handler.recoveryCodesLeft(user)).isZero();
    }

    @Test
    @DisplayName("AUTH-43 : TOTP actif, sa date d'activation et les codes non utilisés")
    void auth43EnabledCountsUnusedCodes() {
        String code = enabled().getFirst();
        new SecondFactorCheck(mfa.totp, mfa.codes, mfa.sealer, mfa.clock)
                .accepts(user, mfa.totp.lock(user).orElseThrow(), code);

        assertThat(handler.totpEnabledAt(user)).contains(InMemoryMfa.NOW);
        assertThat(handler.recoveryCodesLeft(user)).isEqualTo(9);
    }
}

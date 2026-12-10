package fr.vlegall.seal.mfa.application.handler;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import fr.vlegall.seal.common.ErrorCode;
import fr.vlegall.seal.common.SealException;
import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.mfa.domain.model.RecoveryCodesRenewal;
import fr.vlegall.seal.mfa.domain.model.StoredTotp;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/** AUTH-43, AUTH-55, SEC-20, ADR 0055 : la régénération des codes de secours, branches de refus d’abord. */
class RegenerateRecoveryCodesHandlerTest {

    private final InMemoryMfa mfa = new InMemoryMfa();
    private final RegenerateRecoveryCodesHandler handler =
            new RegenerateRecoveryCodesHandler(mfa.sudo, mfa.totp, new RecoveryCodeIssuer(mfa.codes), mfa.journal);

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
    @DisplayName("AUTH-55 : hors du mode sudo, la régénération est refusée et les codes restent")
    void auth55OutsideSudoIsRefused() {
        enabled();
        mfa.sudoOpen = false;

        assertThatThrownBy(() -> handler.regenerate(user))
                .isInstanceOfSatisfying(
                        SealException.class, e -> assertThat(e.code()).isEqualTo(ErrorCode.REAUTH_REQUIRED));
        assertThat(mfa.codes.unused(user)).isEqualTo(10);
        assertThat(mfa.events).isEmpty();
    }

    @Test
    @DisplayName("AUTH-43 : sans TOTP actif, secret en attente compris, NotEnabled sans journal")
    void auth43NotEnabled() {
        assertThat(handler.regenerate(user)).isEqualTo(new RecoveryCodesRenewal.NotEnabled());
        pending(user);
        assertThat(handler.regenerate(user)).isEqualTo(new RecoveryCodesRenewal.NotEnabled());
        assertThat(mfa.codes.unused(user)).isZero();
        assertThat(mfa.events).isEmpty();
    }

    @Test
    @DisplayName("AUTH-43, SEC-20 : 10 nouveaux codes remplacent les anciens, qui ne valent plus ; journalisé")
    void auth43RegeneratesTenCodes() {
        List<String> old = enabled();
        SecondFactorCheck check = new SecondFactorCheck(mfa.totp, mfa.codes, mfa.sealer, mfa.clock);

        RecoveryCodesRenewal renewal = handler.regenerate(user);

        assertThat(renewal).isInstanceOfSatisfying(RecoveryCodesRenewal.Regenerated.class, regenerated -> {
            assertThat(regenerated.recoveryCodes()).hasSize(10).doesNotContainAnyElementsOf(old);
            StoredTotp factor = mfa.totp.lock(user).orElseThrow();
            assertThat(check.accepts(user, factor, old.getFirst())).isFalse();
            assertThat(check.accepts(user, factor, regenerated.recoveryCodes().getFirst()))
                    .isTrue();
        });
        assertThat(mfa.events).containsExactly("RECOVERY_CODES_REGENERATED");
    }
}

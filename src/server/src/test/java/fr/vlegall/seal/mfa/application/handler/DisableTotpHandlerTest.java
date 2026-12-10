package fr.vlegall.seal.mfa.application.handler;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import fr.vlegall.seal.common.ErrorCode;
import fr.vlegall.seal.common.SealException;
import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.crypto.Base32;
import fr.vlegall.seal.mfa.domain.model.TotpDeactivation;
import fr.vlegall.seal.support.TotpCodes;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/** AUTH-44, SEC-20, ADR 0055 : la désactivation du TOTP, branches de refus d'abord. */
class DisableTotpHandlerTest {

    private final InMemoryMfa mfa = new InMemoryMfa();
    private final DisableTotpHandler handler = new DisableTotpHandler(
            mfa.sudo,
            mfa.totp,
            mfa.codes,
            new SecondFactorCheck(mfa.totp, mfa.codes, mfa.sealer, mfa.clock),
            mfa.journal);
    private final UserId user = InMemoryMfa.user();
    private final byte[] secret = "12345678901234567890".getBytes(StandardCharsets.US_ASCII);
    private final String base32 = Base32.encode(secret);
    private List<String> recoveryCodes = List.of();

    /** TOTP actif, son pas d'activation déjà accepté, et ses 10 codes de secours. */
    private void enabled() {
        byte[] sealed = mfa.sealer.seal(user, secret);
        mfa.totp.savePending(user, sealed, UUID.randomUUID(), InMemoryMfa.NOW);
        mfa.totp.enable(user, sealed, InMemoryMfa.NOW.getEpochSecond() / 30, InMemoryMfa.NOW);
        recoveryCodes = new RecoveryCodeIssuer(mfa.codes).issue(user);
    }

    @Test
    @DisplayName("AUTH-55 : hors du mode sudo, la désactivation est refusée avant toute lecture")
    void auth55DisableOutsideSudoIsRefused() {
        enabled();
        mfa.sudoOpen = false;

        assertThatThrownBy(() -> handler.disable(user, TotpCodes.at(base32, mfa.clock.instant(), 1)))
                .isInstanceOfSatisfying(
                        SealException.class, e -> assertThat(e.code()).isEqualTo(ErrorCode.REAUTH_REQUIRED));
        assertThatThrownBy(() -> handler.refusalWithoutCode(user)).isInstanceOf(SealException.class);
        assertThat(mfa.totp.enabledAt(user)).isPresent();
    }

    @Test
    @DisplayName("AUTH-44 : sans TOTP actif, NotEnabled, sans journal")
    void auth44NotEnabled() {
        assertThat(handler.disable(user, "123456")).isEqualTo(new TotpDeactivation.NotEnabled());
        assertThat(handler.refusalWithoutCode(user)).contains(new TotpDeactivation.NotEnabled());
        assertThat(mfa.events).isEmpty();
    }

    @Test
    @DisplayName("SEC-20, AUTH-42 : un code faux ou déjà accepté est refusé et journalisé ; le TOTP reste actif")
    void sec20WrongOrReplayedCodeIsJournaled() {
        enabled();

        assertThat(handler.disable(user, TotpCodes.at(base32, mfa.clock.instant(), 5)))
                .isEqualTo(new TotpDeactivation.InvalidCode());
        assertThat(handler.disable(user, TotpCodes.at(base32, mfa.clock.instant(), 0)))
                .isEqualTo(new TotpDeactivation.InvalidCode());
        assertThat(mfa.events).containsExactly("LOGIN_FAILED:totp", "LOGIN_FAILED:totp");
        assertThat(mfa.totp.enabledAt(user)).isPresent();
        assertThat(handler.refusalWithoutCode(user)).isEqualTo(Optional.empty());
    }

    @Test
    @DisplayName("AUTH-44, AUTH-43 : un code de secours désactive le TOTP et efface tous les codes")
    void auth44RecoveryCodeDisables() {
        enabled();

        assertThat(handler.disable(user, recoveryCodes.getFirst())).isEqualTo(new TotpDeactivation.Disabled());
        assertThat(mfa.totp.lock(user)).isEmpty();
        assertThat(mfa.codes.unused(user)).isZero();
        assertThat(mfa.events).containsExactly("TOTP_DISABLED");
    }
}

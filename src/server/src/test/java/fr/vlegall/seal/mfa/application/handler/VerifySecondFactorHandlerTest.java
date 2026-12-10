package fr.vlegall.seal.mfa.application.handler;

import static org.assertj.core.api.Assertions.assertThat;

import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.crypto.Base32;
import fr.vlegall.seal.support.TotpCodes;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/** AUTH-24, AUTH-41 à AUTH-43, AUTH-55, SEC-20 : le second facteur à la connexion et au mode sudo. */
class VerifySecondFactorHandlerTest {

    private final InMemoryMfa mfa = new InMemoryMfa();
    private final VerifySecondFactorHandler handler = new VerifySecondFactorHandler(
            mfa.totp, new SecondFactorCheck(mfa.totp, mfa.codes, mfa.sealer, mfa.clock), mfa.journal);

    private final UserId user = InMemoryMfa.user();
    private final byte[] secret = "12345678901234567890".getBytes(StandardCharsets.US_ASCII);
    private final String base32 = Base32.encode(secret);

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
    @DisplayName("AUTH-44 : un secret en attente seulement ne vaut pas second facteur ; le refus est journalisé")
    void auth44PendingSecretIsNotASecondFactor() {
        pending(user);

        assertThat(handler.verify(user, TotpCodes.at(base32, mfa.clock.instant(), 1)))
                .isFalse();
        assertThat(handler.verifyTotp(user, TotpCodes.at(base32, mfa.clock.instant(), 1)))
                .isFalse();
        assertThat(mfa.events).containsExactly("LOGIN_FAILED:totp", "LOGIN_FAILED:totp");
    }

    @Test
    @DisplayName("AUTH-41 : un secret scellé pour un autre compte ne s'ouvre pas")
    void auth41SecretSealedForAnotherAccountDoesNotOpen() {
        byte[] sealed = mfa.sealer.seal(InMemoryMfa.user(), secret);
        mfa.totp.savePending(user, sealed, UUID.randomUUID(), InMemoryMfa.NOW);
        mfa.totp.enable(user, sealed, 0, InMemoryMfa.NOW);

        assertThat(handler.verify(user, TotpCodes.at(base32, mfa.clock.instant(), 1)))
                .isFalse();
        assertThat(mfa.events).containsExactly("LOGIN_FAILED:totp");
    }

    @Test
    @DisplayName("AUTH-42, SEC-20 : un code faux, puis un pas déjà accepté, sont refusés et journalisés")
    void auth42WrongOrReplayedCodeIsRefused() {
        enabled();
        String fresh = TotpCodes.at(base32, mfa.clock.instant(), 1);

        assertThat(handler.verify(user, TotpCodes.at(base32, mfa.clock.instant(), 5)))
                .isFalse();
        assertThat(handler.verify(user, TotpCodes.at(base32, mfa.clock.instant(), 0)))
                .isFalse();
        assertThat(handler.verify(user, fresh)).isTrue();
        assertThat(handler.verify(user, fresh)).isFalse();
        assertThat(mfa.events).containsExactly("LOGIN_FAILED:totp", "LOGIN_FAILED:totp", "LOGIN_FAILED:totp");
    }

    @Test
    @DisplayName("AUTH-43 : un code de secours vaut une fois à la connexion")
    void auth43RecoveryCodeWorksOnce() {
        String code = enabled().getFirst();

        assertThat(handler.verify(user, code)).isTrue();
        assertThat(handler.verify(user, code)).isFalse();
        assertThat(mfa.codes.unused(user)).isEqualTo(9);
        assertThat(mfa.events).containsExactly("LOGIN_FAILED:totp");
    }

    @Test
    @DisplayName("AUTH-55, ADR 0055 : le mode sudo refuse un code de secours, sans le consommer, et accepte le TOTP")
    void auth55SudoRefusesRecoveryCodes() {
        String code = enabled().getFirst();

        assertThat(handler.verifyTotp(user, code)).isFalse();
        assertThat(mfa.codes.unused(user)).isEqualTo(10);
        assertThat(handler.verifyTotp(user, TotpCodes.at(base32, mfa.clock.instant(), 1)))
                .isTrue();
        assertThat(mfa.events).containsExactly("LOGIN_FAILED:totp");
    }
}

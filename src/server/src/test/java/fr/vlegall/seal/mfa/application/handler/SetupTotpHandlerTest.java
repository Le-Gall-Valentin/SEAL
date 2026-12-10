package fr.vlegall.seal.mfa.application.handler;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import fr.vlegall.seal.common.ErrorCode;
import fr.vlegall.seal.common.SealException;
import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.mfa.domain.model.StoredTotp;
import fr.vlegall.seal.mfa.domain.model.TotpSetup;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/** AUTH-40, AUTH-44, ADR 0055 : le setup du TOTP, branches de refus d'abord, sans Spring ni base. */
class SetupTotpHandlerTest {

    private final InMemoryMfa mfa = new InMemoryMfa();
    private final SetupTotpHandler handler =
            new SetupTotpHandler(mfa.sudo, mfa.totp, mfa.sealer, user -> Optional.of("valentin"), mfa.clock);
    private final UserId user = InMemoryMfa.user();
    private final UUID lineage = UUID.randomUUID();

    @Test
    @DisplayName("AUTH-55 : hors du mode sudo, le setup est refusé et rien n'est écrit")
    void auth55SetupOutsideSudoIsRefused() {
        mfa.sudoOpen = false;

        assertThatThrownBy(() -> handler.begin(user, lineage))
                .isInstanceOfSatisfying(
                        SealException.class, e -> assertThat(e.code()).isEqualTo(ErrorCode.REAUTH_REQUIRED));
        assertThat(mfa.totp.lock(user)).isEmpty();
    }

    @Test
    @DisplayName("AUTH-44 : un TOTP actif ne se reprépare pas ; son secret reste en place")
    void auth44ActiveTotpIsNotReplaced() {
        handler.begin(user, lineage);
        byte[] sealed = mfa.totp.lock(user).orElseThrow().sealedSecret();
        mfa.totp.enable(user, sealed, 1, InMemoryMfa.NOW);

        assertThat(handler.begin(user, lineage)).isEqualTo(new TotpSetup.AlreadyEnabled());
        assertThat(mfa.totp.lock(user).orElseThrow().sealedSecret()).isEqualTo(sealed);
    }

    @Test
    @DisplayName("AUTH-44 : une activation concurrente qui gagne l'écriture du secret en attente rend AlreadyEnabled")
    void auth44ConcurrentActivationWinsThePendingWrite() {
        mfa.pendingSaves = false;

        assertThat(handler.begin(user, lineage)).isEqualTo(new TotpSetup.AlreadyEnabled());
    }

    @Test
    @DisplayName("AUTH-40, ADR 0055 (décision 14) : le secret en attente est scellé, lié à la lignée et daté")
    void auth40PendingSecretIsSealedAndBoundToTheLineage() {
        TotpSetup.Ready ready = (TotpSetup.Ready) handler.begin(user, lineage);

        StoredTotp stored = mfa.totp.lock(user).orElseThrow();
        assertThat(stored.enabled()).isFalse();
        assertThat(stored.pendingLineage()).isEqualTo(lineage);
        assertThat(stored.pendingAt()).isEqualTo(InMemoryMfa.NOW);
        assertThat(mfa.sealer.open(user, stored.sealedSecret())).isPresent();
        assertThat(ready.uri())
                .startsWith("otpauth://totp/SEAL:valentin?secret=" + ready.secret())
                .contains("&issuer=SEAL&algorithm=SHA1&digits=6&period=30");
    }
}

package fr.vlegall.seal.mfa.application.handler;

import static org.assertj.core.api.Assertions.assertThat;

import fr.vlegall.seal.common.SealProperties;
import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.mfa.domain.model.TotpActivation;
import fr.vlegall.seal.mfa.domain.model.TotpSetup;
import fr.vlegall.seal.support.TotpCodes;
import java.net.URI;
import java.nio.file.Path;
import java.time.Duration;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/** AUTH-40, AUTH-42, AUTH-44, ADR 0055 : l'activation du TOTP, branches de refus d'abord. */
class EnableTotpHandlerTest {

    private static final SealProperties PROPERTIES = new SealProperties(
            URI.create("https://localhost:8443"),
            new SealProperties.Security(Duration.ofMinutes(5)),
            new SealProperties.Session(Duration.ofHours(12), Duration.ofMinutes(10)),
            new SealProperties.Mail("SEAL <noreply@seal.localhost>"),
            new SealProperties.Ws(Duration.ofSeconds(10)),
            Path.of("data"));

    private final InMemoryMfa mfa = new InMemoryMfa();
    private final SetupTotpHandler setup =
            new SetupTotpHandler(mfa.sudo, mfa.totp, mfa.sealer, user -> Optional.of("valentin"), mfa.clock);
    private final EnableTotpHandler handler = new EnableTotpHandler(
            mfa.totp, mfa.sealer, new RecoveryCodeIssuer(mfa.codes), mfa.journal, mfa.clock, PROPERTIES);
    private final UserId user = InMemoryMfa.user();
    private final UUID lineage = UUID.randomUUID();

    private String begin() {
        return ((TotpSetup.Ready) setup.begin(user, lineage)).secret();
    }

    private String code(String secret) {
        return TotpCodes.at(secret, mfa.clock.instant(), 0);
    }

    @Test
    @DisplayName("AUTH-44 : sans secret en attente, l'activation est refusée sans rien écrire")
    void auth44NoPendingSecret() {
        assertThat(handler.enable(user, lineage, "123456")).isEqualTo(new TotpActivation.NoPendingSecret());
        assertThat(handler.refusalWithoutCode(user, lineage)).contains(new TotpActivation.NoPendingSecret());
        assertThat(mfa.events).isEmpty();
    }

    @Test
    @DisplayName("ADR 0055 (décision 14) : une autre lignée n'active pas le secret, même avec le bon code")
    void adr0055OtherLineageCannotEnable() {
        String secret = begin();

        assertThat(handler.enable(user, UUID.randomUUID(), code(secret)))
                .isEqualTo(new TotpActivation.NoPendingSecret());
        assertThat(mfa.totp.enabledAt(user)).isEmpty();
    }

    @Test
    @DisplayName("ADR 0055 (décision 14) : le secret en attente expire au bout de 10 minutes")
    void adr0055PendingSecretExpiresAfterTenMinutes() {
        String secret = begin();
        mfa.clock.advance(Duration.ofMinutes(10));

        assertThat(handler.enable(user, lineage, code(secret))).isEqualTo(new TotpActivation.NoPendingSecret());
        assertThat(mfa.totp.enabledAt(user)).isEmpty();
    }

    @Test
    @DisplayName("AUTH-42 : un code faux est refusé ; le secret reste en attente et rien n'est journalisé")
    void auth42WrongCodeIsRefused() {
        String secret = begin();

        assertThat(handler.enable(user, lineage, TotpCodes.at(secret, mfa.clock.instant(), 5)))
                .isEqualTo(new TotpActivation.InvalidCode());
        assertThat(mfa.totp.enabledAt(user)).isEmpty();
        assertThat(mfa.events).isEmpty();
    }

    @Test
    @DisplayName("AUTH-41 : un secret scellé pour un autre compte ne s'ouvre pas ; l'activation échoue fermée")
    void auth41SecretSealedForAnotherAccountFailsClosed() {
        String secret = begin();
        UserId other = InMemoryMfa.user();
        byte[] sealed = mfa.totp.lock(user).orElseThrow().sealedSecret();
        mfa.totp.savePending(other, sealed, lineage, mfa.clock.instant());

        assertThat(handler.enable(other, lineage, code(secret))).isEqualTo(new TotpActivation.InvalidCode());
    }

    @Test
    @DisplayName("AUTH-40, AUTH-43 : le bon code active le TOTP, rend 10 codes de secours et journalise")
    void auth40RightCodeEnables() {
        String secret = begin();

        TotpActivation result = handler.enable(user, lineage, code(secret));

        assertThat(result)
                .isInstanceOfSatisfying(
                        TotpActivation.Enabled.class,
                        enabled -> assertThat(enabled.recoveryCodes()).hasSize(10));
        assertThat(mfa.totp.enabledAt(user)).contains(InMemoryMfa.NOW);
        assertThat(mfa.codes.unused(user)).isEqualTo(10);
        assertThat(mfa.events).containsExactly("TOTP_ENABLED");
        assertThat(handler.enable(user, lineage, code(secret))).isEqualTo(new TotpActivation.AlreadyEnabled());
    }
}

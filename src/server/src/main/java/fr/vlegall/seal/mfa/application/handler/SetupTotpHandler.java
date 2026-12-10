package fr.vlegall.seal.mfa.application.handler;

import fr.vlegall.seal.common.ApplicationService;
import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.crypto.Base32;
import fr.vlegall.seal.crypto.Totp;
import fr.vlegall.seal.mfa.application.port.in.SetupTotpUseCase;
import fr.vlegall.seal.mfa.domain.model.StoredTotp;
import fr.vlegall.seal.mfa.domain.model.TotpSetup;
import fr.vlegall.seal.mfa.domain.port.out.AccountNamePort;
import fr.vlegall.seal.mfa.domain.port.out.SecretSealer;
import fr.vlegall.seal.mfa.domain.port.out.SudoModePort;
import fr.vlegall.seal.mfa.domain.port.out.TotpFactorRepository;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.util.UUID;
import org.springframework.transaction.annotation.Transactional;

@ApplicationService
public class SetupTotpHandler implements SetupTotpUseCase {

    private final SudoModePort sudo;
    private final TotpFactorRepository factors;
    private final SecretSealer sealer;
    private final AccountNamePort accounts;
    private final Clock clock;

    public SetupTotpHandler(
            SudoModePort sudo,
            TotpFactorRepository factors,
            SecretSealer sealer,
            AccountNamePort accounts,
            Clock clock) {
        this.sudo = sudo;
        this.factors = factors;
        this.sealer = sealer;
        this.accounts = accounts;
        this.clock = clock;
    }

    /**
     * AUTH-40, AUTH-55, ADR 0055 : en mode sudo, un secret neuf de 160 bits remplace le secret en attente. Le secret et
     * son URI ne sont rendus qu'ici, avant l'activation (AUTH-41). Le secret est lié à la lignée de la session (ADR 0055,
     * décision 14).
     */
    @Override
    @Transactional
    public TotpSetup begin(UserId user, UUID lineage) {
        sudo.require();
        if (factors.lock(user).filter(StoredTotp::enabled).isPresent()) {
            return new TotpSetup.AlreadyEnabled();
        }
        String username = accounts.activeUsername(user)
                .orElseThrow(() -> new IllegalStateException("compte inactif en session complète"));
        byte[] secret = Totp.newSecret();
        if (!factors.savePending(user, sealer.seal(user, secret), lineage, clock.instant())) {
            return new TotpSetup.AlreadyEnabled();
        }
        String encoded = Base32.encode(secret);
        return new TotpSetup.Ready(encoded, uri(username, encoded));
    }

    /** AUTH-40 : format de Key Uri, libellé {@code SEAL:<identifiant>}. */
    static String uri(String username, String secret) {
        return "otpauth://totp/SEAL:" + URLEncoder.encode(username, StandardCharsets.UTF_8) + "?secret=" + secret
                + "&issuer=SEAL&algorithm=SHA1&digits=" + Totp.DIGITS + "&period=" + Totp.PERIOD_SECONDS;
    }
}

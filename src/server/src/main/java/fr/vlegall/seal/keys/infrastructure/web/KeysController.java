package fr.vlegall.seal.keys.infrastructure.web;

import fr.vlegall.seal.common.ErrorCode;
import fr.vlegall.seal.common.SealException;
import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.common.web.Base64Url;
import fr.vlegall.seal.keys.application.port.in.CreateChallengeUseCase;
import fr.vlegall.seal.keys.application.port.in.PublishIdentityUseCase;
import fr.vlegall.seal.keys.application.port.in.PublishSubkeyUseCase;
import fr.vlegall.seal.keys.application.port.in.RegenerateRecoveryKeyUseCase;
import fr.vlegall.seal.keys.application.port.in.ResetIdentityUseCase;
import fr.vlegall.seal.keys.application.port.in.SaveVaultUseCase;
import fr.vlegall.seal.keys.application.port.in.VaultQuery;
import fr.vlegall.seal.keys.domain.model.IdentityPublication;
import fr.vlegall.seal.keys.domain.model.IdentityReset;
import fr.vlegall.seal.keys.domain.model.RecoveryKeyRegeneration;
import fr.vlegall.seal.keys.domain.model.SubkeyKem;
import fr.vlegall.seal.keys.domain.model.SubkeyPublication;
import fr.vlegall.seal.keys.infrastructure.web.dto.CertificateView;
import fr.vlegall.seal.keys.infrastructure.web.dto.ChallengeView;
import fr.vlegall.seal.keys.infrastructure.web.dto.PublishIdentityRequest;
import fr.vlegall.seal.keys.infrastructure.web.dto.PublishSubkeyRequest;
import fr.vlegall.seal.keys.infrastructure.web.dto.ResetIdentityRequest;
import fr.vlegall.seal.keys.infrastructure.web.dto.VaultRequest;
import fr.vlegall.seal.keys.infrastructure.web.dto.VaultView;
import fr.vlegall.seal.security.ratelimit.RateLimit;
import fr.vlegall.seal.security.ratelimit.RateLimiter;
import fr.vlegall.seal.security.web.CurrentUser;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/**
 * Clés du compte de la session (KEY-03 à KEY-05, KEY-32, KEY-34, KEY-35), réservées à la session complète dans
 * {@code SecurityConfig}.
 * Aucun identifiant de compte dans l'URL ni dans le corps : chaque route ne touche que les clés de l'appelant (A01).
 */
@RestController
@RequestMapping("/api/v1/keys")
public class KeysController {

    private final CreateChallengeUseCase challenges;
    private final PublishIdentityUseCase identities;
    private final PublishSubkeyUseCase subkeys;
    private final VaultQuery vaults;
    private final SaveVaultUseCase vaultSaver;
    private final ResetIdentityUseCase resets;
    private final RegenerateRecoveryKeyUseCase recoveryKeys;
    private final RateLimiter limiter;

    public KeysController(
            CreateChallengeUseCase challenges,
            PublishIdentityUseCase identities,
            PublishSubkeyUseCase subkeys,
            VaultQuery vaults,
            SaveVaultUseCase vaultSaver,
            ResetIdentityUseCase resets,
            RegenerateRecoveryKeyUseCase recoveryKeys,
            RateLimiter limiter) {
        this.challenges = challenges;
        this.identities = identities;
        this.subkeys = subkeys;
        this.vaults = vaults;
        this.vaultSaver = vaultSaver;
        this.resets = resets;
        this.recoveryKeys = recoveryKeys;
        this.limiter = limiter;
    }

    /** KEY-03 : 32 octets, 5 minutes ; remplace le défi précédent (ADR 0025, point 8). */
    @PostMapping("/challenge")
    public ChallengeView challenge(@CurrentUser UserId user) {
        return ChallengeView.of(challenges.create(user));
    }

    /** KEY-03, KEY-04 : statuts de l'ADR 0025, point 5. */
    @PutMapping("/identity")
    public CertificateView identity(@CurrentUser UserId user, @Valid @RequestBody PublishIdentityRequest body) {
        IdentityPublication result = identities.publish(
                user,
                Base64Url.decode(body.ikPublic()),
                Base64Url.decode(body.challenge()),
                Base64Url.decode(body.signature()));
        return switch (result) {
            case IdentityPublication.Published published -> CertificateView.of(published.certificate());
            case IdentityPublication.ChallengeExpired expired -> throw new SealException(ErrorCode.CODE_EXPIRED);
            case IdentityPublication.InvalidSignature invalid -> throw new SealException(ErrorCode.INVALID_SIGNATURE);
            case IdentityPublication.Refused refused -> throw new SealException(ErrorCode.FORBIDDEN);
        };
    }

    /**
     * KEY-34 : nouvelle IK et nouveau coffre, en mode sudo et en une transaction ; statuts de l'ADR 0036, point 1. Le
     * mode sudo et le compte actif sont vérifiés par le handler (SEC-03), qui lève 403. Un jeton des 3
     * réinitialisations par 24 heures est pris avant l'appel, hors transaction, et rendu pour tout refus (point 7).
     */
    @PostMapping("/identity/reset")
    public CertificateView reset(@CurrentUser UserId user, @Valid @RequestBody ResetIdentityRequest body) {
        limiter.consume(RateLimit.IDENTITY_RESETS_PER_USER, user);
        IdentityReset result = null;
        try {
            result = resets.reset(
                    user,
                    Base64Url.decode(body.ikPublic()),
                    Base64Url.decode(body.challenge()),
                    Base64Url.decode(body.signature()),
                    body.vault().toVault());
        } finally {
            // Seule une réinitialisation réussie garde son jeton : refus, exception ou sudo échu le rendent.
            if (!(result instanceof IdentityReset.Reset)) {
                limiter.refund(RateLimit.IDENTITY_RESETS_PER_USER, user);
            }
        }
        return switch (result) {
            case IdentityReset.Reset reset -> CertificateView.of(reset.certificate());
            case IdentityReset.NoVault none -> throw new SealException(ErrorCode.KEY_NOT_FOUND);
            case IdentityReset.ChallengeExpired expired -> throw new SealException(ErrorCode.CODE_EXPIRED);
            case IdentityReset.InvalidSignature invalid -> throw new SealException(ErrorCode.INVALID_SIGNATURE);
            case IdentityReset.SameKey same -> throw new SealException(ErrorCode.FORBIDDEN);
            case IdentityReset.VaultConflict conflict -> throw new SealException(ErrorCode.VAULT_VERSION_CONFLICT);
        };
    }

    /** KEY-05 : 204 ; statuts de l'ADR 0025, points 5, 7 et 15. */
    @PostMapping("/subkeys")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void subkey(@CurrentUser UserId user, @Valid @RequestBody PublishSubkeyRequest body) {
        SubkeyPublication result = subkeys.publish(
                user,
                Base64Url.decode(body.certSerial()),
                Base64Url.decode(body.ekId()),
                SubkeyKem.of(body.kem()),
                Base64Url.decode(body.ekPublic()),
                body.createdAt(),
                body.expiresAt(),
                Base64Url.decode(body.signature()));
        switch (result) {
            case SubkeyPublication.Published published -> {}
            case SubkeyPublication.NoCurrentCertificate none -> throw new SealException(ErrorCode.KEY_NOT_FOUND);
            case SubkeyPublication.OutOfBounds bounds ->
                throw new SealException(
                        ErrorCode.VALIDATION_FAILED, bounds.fields().toArray(String[]::new));
            case SubkeyPublication.InvalidSignature invalid -> throw new SealException(ErrorCode.INVALID_SIGNATURE);
            case SubkeyPublication.LimitReached limit -> throw new SealException(ErrorCode.FORBIDDEN);
            case SubkeyPublication.DuplicateEkId duplicate ->
                throw new SealException(ErrorCode.VALIDATION_FAILED, "ekId");
        }
    }

    /** KEY-33 : le coffre du compte, 404 {@code KEY_NOT_FOUND} s'il n'en a pas encore. */
    @GetMapping("/vault")
    public VaultView vault(@CurrentUser UserId user) {
        return vaults.read(user).map(VaultView::of).orElseThrow(() -> new SealException(ErrorCode.KEY_NOT_FOUND));
    }

    /** KEY-32 : 204, ou 409 {@code VAULT_VERSION_CONFLICT} si la version ne suit pas l'enregistrée (ADR 0025, point 6). */
    @PutMapping("/vault")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void saveVault(@CurrentUser UserId user, @Valid @RequestBody VaultRequest body) {
        if (!vaultSaver.save(user, body.toVault())) {
            throw new SealException(ErrorCode.VAULT_VERSION_CONFLICT);
        }
    }

    /**
     * KEY-35, ADR 0054 (décision 2) : 204 ; le mode sudo est vérifié par le handler (SEC-03), 403
     * {@code REAUTH_REQUIRED} ; 404 {@code KEY_NOT_FOUND} sans coffre, 409 {@code VAULT_VERSION_CONFLICT} si la version
     * ne suit pas l'enregistrée.
     */
    @PutMapping("/vault/recovery")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void regenerateRecoveryKey(@CurrentUser UserId user, @Valid @RequestBody VaultRequest body) {
        switch (recoveryKeys.regenerate(user, body.toVault())) {
            case RecoveryKeyRegeneration.Regenerated regenerated -> {}
            case RecoveryKeyRegeneration.NoVault none -> throw new SealException(ErrorCode.KEY_NOT_FOUND);
            case RecoveryKeyRegeneration.VaultConflict conflict ->
                throw new SealException(ErrorCode.VAULT_VERSION_CONFLICT);
        }
    }
}

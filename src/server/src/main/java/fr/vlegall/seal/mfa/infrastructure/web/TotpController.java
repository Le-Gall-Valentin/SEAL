package fr.vlegall.seal.mfa.infrastructure.web;

import fr.vlegall.seal.common.ErrorCode;
import fr.vlegall.seal.common.SealException;
import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.mfa.application.port.in.DisableTotpUseCase;
import fr.vlegall.seal.mfa.application.port.in.EnableTotpUseCase;
import fr.vlegall.seal.mfa.application.port.in.RegenerateRecoveryCodesUseCase;
import fr.vlegall.seal.mfa.application.port.in.SetupTotpUseCase;
import fr.vlegall.seal.mfa.domain.model.RecoveryCodesRenewal;
import fr.vlegall.seal.mfa.domain.model.TotpActivation;
import fr.vlegall.seal.mfa.domain.model.TotpDeactivation;
import fr.vlegall.seal.mfa.domain.model.TotpSetup;
import fr.vlegall.seal.mfa.infrastructure.web.dto.RecoveryCodesResponse;
import fr.vlegall.seal.mfa.infrastructure.web.dto.TotpCodeRequest;
import fr.vlegall.seal.mfa.infrastructure.web.dto.TotpSetupResponse;
import fr.vlegall.seal.security.ratelimit.RateLimit;
import fr.vlegall.seal.security.ratelimit.RateLimiter;
import fr.vlegall.seal.security.session.SealAuthorities;
import fr.vlegall.seal.security.session.SessionEstablisher;
import fr.vlegall.seal.security.session.SessionLineage;
import fr.vlegall.seal.security.session.SessionRevocation;
import fr.vlegall.seal.security.web.CurrentUser;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import java.util.Optional;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/**
 * TOTP du compte (AUTH-40 à AUTH-44, ADR 0055, section 14.2). La règle d'accès est dans {@code SecurityConfig} : session
 * complète seulement ; le mode sudo est vérifié par les handlers (SEC-03). AUTH-42 : chaque code présenté prend d'abord
 * un essai de la limite TOTP (15.2), hors transaction (ADR 0013), commune à toutes les vérifications (ADR 0055).
 */
@RestController
@RequestMapping("/api/v1/account/totp")
public class TotpController {

    private final SetupTotpUseCase setup;
    private final EnableTotpUseCase enable;
    private final DisableTotpUseCase disable;
    private final RegenerateRecoveryCodesUseCase recoveryCodes;
    private final RateLimiter limiter;
    private final SessionEstablisher sessions;
    private final SessionRevocation revocation;

    public TotpController(
            SetupTotpUseCase setup,
            EnableTotpUseCase enable,
            DisableTotpUseCase disable,
            RegenerateRecoveryCodesUseCase recoveryCodes,
            RateLimiter limiter,
            SessionEstablisher sessions,
            SessionRevocation revocation) {
        this.setup = setup;
        this.enable = enable;
        this.disable = disable;
        this.recoveryCodes = recoveryCodes;
        this.limiter = limiter;
        this.sessions = sessions;
        this.revocation = revocation;
    }

    /** 200 {@code {secret, uri}} ; 403 {@code REAUTH_REQUIRED} hors sudo, {@code FORBIDDEN} si le TOTP est actif. */
    @PostMapping("/setup")
    public TotpSetupResponse setup(@CurrentUser UserId user, HttpServletRequest request) {
        return switch (setup.begin(user, lineage(request))) {
            case TotpSetup.Ready ready -> new TotpSetupResponse(ready.secret(), ready.uri());
            case TotpSetup.AlreadyEnabled enabled -> throw new SealException(ErrorCode.FORBIDDEN);
        };
    }

    /**
     * 200 {@code {recoveryCodes}} ; 422 {@code INVALID_CODE}, ou {@code CODE_EXPIRED} sans secret activable par cette session (ADR 0055,
     * décision 14) ; 429
     * {@code RATE_LIMITED}. AUTH-24, ADR 0055 : la session qui active gagne le facteur TOTP, sous un nouvel identifiant
     * et sans jeton CSRF (AUTH-23, AUTH-60) ; les WebSockets des autres sessions se ferment (TRN-12), et leurs requêtes
     * suivantes répondent {@code MFA_REQUIRED}.
     */
    @PostMapping("/enable")
    public RecoveryCodesResponse enable(
            @CurrentUser UserId user,
            @Valid @RequestBody TotpCodeRequest body,
            HttpServletRequest request,
            HttpServletResponse response) {
        UUID lineage = lineage(request);
        // 15.2, ADR 0055 (décision 14) : seule une requête qui vérifie un code prend un essai.
        Optional<TotpActivation> refusal = enable.refusalWithoutCode(user, lineage);
        if (refusal.isPresent()) {
            throw refused(refusal.get());
        }
        limiter.consume(RateLimit.TOTP_ATTEMPTS_PER_USER, user);
        TotpActivation activation = enable.enable(user, lineage, body.code());
        if (!(activation instanceof TotpActivation.Enabled enabled)) {
            throw refused(activation);
        }
        sessions.refreshFactor(SealAuthorities.FACTOR_TOTP, request, response);
        revocation.disconnectOthers(user, request.getSession().getId());
        return new RecoveryCodesResponse(enabled.recoveryCodes());
    }

    private static SealException refused(TotpActivation activation) {
        return switch (activation) {
            case TotpActivation.NoPendingSecret none -> new SealException(ErrorCode.CODE_EXPIRED);
            case TotpActivation.InvalidCode invalid -> new SealException(ErrorCode.INVALID_CODE);
            case TotpActivation.AlreadyEnabled enabled -> new SealException(ErrorCode.FORBIDDEN);
            case TotpActivation.Enabled enabled -> throw new IllegalArgumentException("activation réussie");
        };
    }

    /**
     * 204 ; 403 {@code REAUTH_REQUIRED} hors sudo, {@code FORBIDDEN} sans TOTP actif ; 422 {@code INVALID_CODE} ; 429
     * {@code RATE_LIMITED}.
     */
    @PostMapping("/disable")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void disable(@CurrentUser UserId user, @Valid @RequestBody TotpCodeRequest body) {
        // 15.2, ADR 0055 (décision 14) : hors sudo ou sans TOTP actif, le refus ne prend pas d'essai.
        Optional<TotpDeactivation> refusal = disable.refusalWithoutCode(user);
        if (refusal.isPresent()) {
            throw refused(refusal.get());
        }
        limiter.consume(RateLimit.TOTP_ATTEMPTS_PER_USER, user);
        TotpDeactivation deactivation = disable.disable(user, body.code());
        if (!(deactivation instanceof TotpDeactivation.Disabled)) {
            throw refused(deactivation);
        }
    }

    private static SealException refused(TotpDeactivation deactivation) {
        return switch (deactivation) {
            case TotpDeactivation.NotEnabled none -> new SealException(ErrorCode.FORBIDDEN);
            case TotpDeactivation.InvalidCode invalid -> new SealException(ErrorCode.INVALID_CODE);
            case TotpDeactivation.Disabled disabled -> throw new IllegalArgumentException("désactivation réussie");
        };
    }

    /** 200 {@code {recoveryCodes}} ; 403 {@code REAUTH_REQUIRED} hors sudo, {@code FORBIDDEN} sans TOTP actif. */
    @PostMapping("/recovery-codes")
    public RecoveryCodesResponse recoveryCodes(@CurrentUser UserId user) {
        return switch (recoveryCodes.regenerate(user)) {
            case RecoveryCodesRenewal.Regenerated regenerated -> new RecoveryCodesResponse(regenerated.recoveryCodes());
            case RecoveryCodesRenewal.NotEnabled none -> throw new SealException(ErrorCode.FORBIDDEN);
        };
    }

    /** Lignée de la session courante ; le filtre de lignée refuse toute session complète qui n'en a pas (ADR 0055). */
    private static UUID lineage(HttpServletRequest request) {
        return SessionLineage.of(request.getSession(false))
                .map(SessionLineage::id)
                .orElseThrow(() -> new IllegalStateException("session complète sans lignée"));
    }
}

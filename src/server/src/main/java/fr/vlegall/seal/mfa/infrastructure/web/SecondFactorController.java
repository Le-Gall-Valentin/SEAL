package fr.vlegall.seal.mfa.infrastructure.web;

import fr.vlegall.seal.common.ErrorCode;
import fr.vlegall.seal.common.SealException;
import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.mfa.application.port.in.VerifySecondFactorUseCase;
import fr.vlegall.seal.mfa.infrastructure.web.dto.TotpCodeRequest;
import fr.vlegall.seal.security.ratelimit.RateLimit;
import fr.vlegall.seal.security.ratelimit.RateLimiter;
import fr.vlegall.seal.security.session.SealAuthorities;
import fr.vlegall.seal.security.session.SessionEstablisher;
import fr.vlegall.seal.security.session.TotpRequirement;
import fr.vlegall.seal.security.web.CurrentUser;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/**
 * AUTH-24, ADR 0055 : second facteur de la connexion, {@code POST /api/v1/auth/login/totp}. La règle d'accès est dans
 * {@code SecurityConfig} : session complète, sans exiger le facteur TOTP qu'elle vient chercher.
 */
@RestController
@RequestMapping("/api/v1/auth")
public class SecondFactorController {

    private final VerifySecondFactorUseCase secondFactor;
    private final TotpRequirement totp;
    private final RateLimiter limiter;
    private final SessionEstablisher sessions;

    public SecondFactorController(
            VerifySecondFactorUseCase secondFactor,
            TotpRequirement totp,
            RateLimiter limiter,
            SessionEstablisher sessions) {
        this.secondFactor = secondFactor;
        this.totp = totp;
        this.limiter = limiter;
        this.sessions = sessions;
    }

    /**
     * Hors de toute transaction. 204 sous un nouvel identifiant de session et sans jeton CSRF (AUTH-23, AUTH-60), avec
     * le facteur TOTP daté ; 403 {@code FORBIDDEN} pour une session qui n'attend pas de second facteur, 422
     * {@code INVALID_CODE} pour un code faux ou un pas déjà accepté, 429 {@code RATE_LIMITED} au-delà de 5 essais par 5
     * minutes (AUTH-42).
     */
    @PostMapping("/login/totp")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void loginTotp(
            @CurrentUser UserId user,
            Authentication authentication,
            @Valid @RequestBody TotpCodeRequest body,
            HttpServletRequest request,
            HttpServletResponse response) {
        if (!totp.awaitsTotp(authentication)) {
            throw new SealException(ErrorCode.FORBIDDEN);
        }
        limiter.consume(RateLimit.TOTP_ATTEMPTS_PER_USER, user);
        if (!secondFactor.verify(user, body.code())) {
            throw new SealException(ErrorCode.INVALID_CODE);
        }
        sessions.refreshFactor(SealAuthorities.FACTOR_TOTP, request, response);
    }
}

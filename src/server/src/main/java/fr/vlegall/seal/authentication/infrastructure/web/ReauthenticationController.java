package fr.vlegall.seal.authentication.infrastructure.web;

import fr.vlegall.seal.authentication.application.port.in.ReauthenticateUseCase;
import fr.vlegall.seal.authentication.application.port.in.ReauthenticateWithTotpUseCase;
import fr.vlegall.seal.authentication.infrastructure.web.dto.ReauthRequest;
import fr.vlegall.seal.common.ErrorCode;
import fr.vlegall.seal.common.SealException;
import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.security.ratelimit.RateLimit;
import fr.vlegall.seal.security.ratelimit.RateLimiter;
import fr.vlegall.seal.security.session.SealAuthorities;
import fr.vlegall.seal.security.session.SessionEstablisher;
import fr.vlegall.seal.security.web.ClientAddress;
import fr.vlegall.seal.security.web.CurrentUser;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import java.util.Objects;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/**
 * Mode sudo par mot de passe ou par code TOTP (AUTH-55, section 14.1 du CDC, ADR 0034, ADR 0055). La règle d'accès est dans
 * {@code SecurityConfig} : session complète seulement.
 */
@RestController
@RequestMapping("/api/v1/auth")
public class ReauthenticationController {

    private final ReauthenticateUseCase reauthentication;
    private final ReauthenticateWithTotpUseCase totpReauthentication;
    private final PasswordCheckLimits limits;
    private final RateLimiter limiter;
    private final SessionEstablisher sessions;

    public ReauthenticationController(
            ReauthenticateUseCase reauthentication,
            ReauthenticateWithTotpUseCase totpReauthentication,
            PasswordCheckLimits limits,
            RateLimiter limiter,
            SessionEstablisher sessions) {
        this.reauthentication = reauthentication;
        this.totpReauthentication = totpReauthentication;
        this.limits = limits;
        this.limiter = limiter;
        this.sessions = sessions;
    }

    /**
     * Hors de toute transaction. Un mauvais mot de passe répond 401 {@code INVALID_CREDENTIALS}, comme la connexion :
     * le client ne termine la session que sur {@code UNAUTHENTICATED}. Une réussite redate le facteur mot de passe, sous
     * un nouvel identifiant de session et un nouveau jeton CSRF.
     */
    @PostMapping("/reauth")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void reauth(
            @CurrentUser UserId user,
            @Valid @RequestBody ReauthRequest body,
            HttpServletRequest request,
            HttpServletResponse response) {
        String code = body.code();
        if (code != null) {
            reauthByTotp(user, code, request, response);
            return;
        }
        String password = Objects.requireNonNull(body.password(), "password");
        String ip = ClientAddress.key(request.getRemoteAddr());
        limits.take(user, ip);
        if (!reauthentication.reauthenticate(user, password)) {
            throw new SealException(ErrorCode.INVALID_CREDENTIALS);
        }
        // La session est redatée d'abord : si elle échoue, les jetons ne sont pas rendus (échec fermé).
        sessions.refreshFactor(SealAuthorities.FACTOR_PASSWORD, request, response);
        limits.succeeded(user, ip);
    }

    /**
     * AUTH-55, ADR 0055 : un code TOTP, jamais de secours ; il prend un essai de la limite TOTP (AUTH-42, 15.2). Un code
     * faux, déjà accepté ou sans TOTP actif répond 422 {@code INVALID_CODE}, comme à la connexion.
     */
    private void reauthByTotp(UserId user, String code, HttpServletRequest request, HttpServletResponse response) {
        limiter.consume(RateLimit.TOTP_ATTEMPTS_PER_USER, user);
        if (!totpReauthentication.reauthenticate(user, code)) {
            throw new SealException(ErrorCode.INVALID_CODE);
        }
        sessions.refreshFactor(SealAuthorities.FACTOR_TOTP, request, response);
    }
}

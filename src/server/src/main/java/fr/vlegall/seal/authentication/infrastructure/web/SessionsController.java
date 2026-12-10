package fr.vlegall.seal.authentication.infrastructure.web;

import fr.vlegall.seal.authentication.infrastructure.web.dto.SessionsResponse;
import fr.vlegall.seal.common.ErrorCode;
import fr.vlegall.seal.common.SealException;
import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.security.ratelimit.RateLimit;
import fr.vlegall.seal.security.ratelimit.RateLimiter;
import fr.vlegall.seal.security.session.SessionLineage;
import fr.vlegall.seal.security.session.SessionRevocation;
import fr.vlegall.seal.security.web.CurrentUser;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpSession;
import java.time.Instant;
import java.util.Optional;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/**
 * AUTH-54, ADR 0055 (décision 8), section 14.2 : sessions du compte, listées et révoquées par lignée. La règle d'accès
 * est dans {@code SecurityConfig} : session complète seulement ; chaque session est cherchée parmi celles du compte de la
 * session (SEC-03).
 */
@RestController
@RequestMapping("/api/v1/account/sessions")
public class SessionsController {

    private static final String OTHERS = "others";

    private final SessionRevocation revocation;
    private final RateLimiter limiter;

    public SessionsController(SessionRevocation revocation, RateLimiter limiter) {
        this.revocation = revocation;
        this.limiter = limiter;
    }

    @GetMapping
    public SessionsResponse list(@CurrentUser UserId user, HttpServletRequest request) {
        Optional<UUID> current = currentLineage(request);
        HttpSession own = request.getSession();
        Instant now = Instant.ofEpochMilli(own.getLastAccessedTime());
        return new SessionsResponse(revocation.list(user, own.getId(), now).stream()
                .map(session -> new SessionsResponse.Item(
                        session.lineage().id(),
                        current.map(session.lineage().id()::equals).orElse(false),
                        session.createdAt(),
                        session.lastActiveAt(),
                        session.lineage().device().browser(),
                        session.lineage().device().os(),
                        session.lineage().ip()))
                .toList());
    }

    /**
     * 204 ; 403 {@code FORBIDDEN} pour la session courante, qui se ferme par {@code logout} ; 404 {@code NOT_FOUND} pour
     * une lignée inconnue ou d'un autre compte, indiscernables ; 429 {@code RATE_LIMITED} au-delà de 15.2 (ADR 0055,
     * décision 8), chaque révocation inscrivant sa lignée.
     */
    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void revoke(@CurrentUser UserId user, @PathVariable UUID id, HttpServletRequest request) {
        if (currentLineage(request).map(id::equals).orElse(false)) {
            throw new SealException(ErrorCode.FORBIDDEN);
        }
        limiter.consume(RateLimit.SESSION_REVOCATIONS_PER_USER, user);
        if (!revocation.revokeLineage(user, id)) {
            throw new SealException(ErrorCode.NOT_FOUND);
        }
    }

    /** {@code scope=others} : 204, toutes les autres sessions fermées ; toute autre valeur, 400. */
    @DeleteMapping
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void revokeOthers(@CurrentUser UserId user, @RequestParam String scope, HttpServletRequest request) {
        if (!OTHERS.equals(scope)) {
            throw new SealException(ErrorCode.VALIDATION_FAILED);
        }
        revocation.revokeOthers(user, request.getSession().getId());
    }

    private static Optional<UUID> currentLineage(HttpServletRequest request) {
        return SessionLineage.of(request.getSession(false)).map(SessionLineage::id);
    }
}

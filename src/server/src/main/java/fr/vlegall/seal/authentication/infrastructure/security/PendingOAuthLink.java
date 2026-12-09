package fr.vlegall.seal.authentication.infrastructure.security;

import fr.vlegall.seal.common.UserId;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpSession;
import java.io.Serial;
import java.io.Serializable;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import org.springframework.stereotype.Component;

/**
 * ACC-04, ADR 0055 : liaison demandée par {@code POST /account/identities/{provider}/link}, gardée dans la session
 * complète. Le départ OAuth suivant vers ce fournisseur, depuis la même session et pour le même compte, la consomme : il
 * devient une liaison au lieu d'une ré-authentification. Elle vit 10 minutes, la durée du mode sudo qu'elle exige.
 */
@Component
public final class PendingOAuthLink {

    static final String ATTRIBUTE = "fr.vlegall.seal.oauth.link";

    private static final Duration LIFETIME = Duration.ofMinutes(10);

    private final Clock clock;

    public PendingOAuthLink(Clock clock) {
        this.clock = clock;
    }

    /** Remplace toute liaison demandée auparavant par la session. */
    public void remember(HttpServletRequest request, UserId user, String registrationId) {
        request.getSession(true)
                .setAttribute(
                        ATTRIBUTE,
                        new Snapshot(
                                user.value().toString(),
                                registrationId,
                                clock.instant().plus(LIFETIME)));
    }

    /** Vrai, et la demande est retirée, si la session a demandé, pour ce compte, une liaison vivante avec ce fournisseur. */
    boolean take(HttpServletRequest request, UserId user, String registrationId) {
        HttpSession session = request.getSession(false);
        if (session == null || !(session.getAttribute(ATTRIBUTE) instanceof Snapshot snapshot)) {
            return false;
        }
        boolean matches = snapshot.user().equals(user.value().toString())
                && snapshot.registrationId().equals(registrationId)
                && clock.instant().isBefore(snapshot.expiresAt());
        if (matches) {
            session.removeAttribute(ATTRIBUTE);
        }
        return matches;
    }

    /** Ce que la session garde : des types de la JDK seulement (ADR 0008). */
    record Snapshot(String user, String registrationId, Instant expiresAt) implements Serializable {

        @Serial
        private static final long serialVersionUID = 1L;
    }
}

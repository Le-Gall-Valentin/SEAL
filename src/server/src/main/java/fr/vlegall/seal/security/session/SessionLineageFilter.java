package fr.vlegall.seal.security.session;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.servlet.http.HttpSession;
import java.io.IOException;
import java.util.Objects;
import java.util.Set;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.filter.OncePerRequestFilter;

/**
 * AUTH-54, ADR 0055 (décision 8) : une session d'une lignée révoquée ou déconnectée est invalidée, et la requête continue
 * sans session (401 sur une route protégée), comme pour une version de mot de passe périmée. Cela couvre la session
 * qu'une migration en cours écrit après la révocation (ADR 0045). Une session authentifiée sans lignée, ouverte avant
 * l'ADR 0055, en reçoit une.
 *
 * <p>Créé par {@code SecurityConfig}, jamais déclaré comme composant : Spring Boot l'enregistrerait une seconde fois
 * comme filtre de servlet.
 */
public final class SessionLineageFilter extends OncePerRequestFilter {

    private final RevokedLineages revoked;
    private final ApplicationEventPublisher events;

    public SessionLineageFilter(RevokedLineages revoked, ApplicationEventPublisher events) {
        this.revoked = Objects.requireNonNull(revoked, "revoked");
        this.events = Objects.requireNonNull(events, "events");
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
        HttpSession session = request.getSession(false);
        if (session != null
                && authentication != null
                && authentication.getPrincipal() instanceof SealPrincipal principal) {
            Object stored = session.getAttribute(SessionLineage.ATTRIBUTE);
            if (stored == null) {
                session.setAttribute(SessionLineage.ATTRIBUTE, SessionLineage.start(request));
            } else if (!(stored instanceof SessionLineage lineage)
                    || revoked.isRevoked(principal.userId(), lineage.id())) {
                // Échec fermé : une lignée illisible vaut une lignée révoquée.
                String id = session.getId();
                session.invalidate();
                // TRN-12 : les WebSockets de la session tombée se ferment aussitôt.
                events.publishEvent(new SessionsEndedEvent(Set.of(id)));
                SecurityContextHolder.clearContext();
            }
        }
        chain.doFilter(request, response);
    }
}

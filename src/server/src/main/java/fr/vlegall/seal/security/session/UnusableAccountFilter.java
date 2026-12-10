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
 * ACC-07, ADR 0055 (décision 14) : une session d'un compte supprimé est invalidée et la requête continue sans session ;
 * une route protégée répond 401. La suppression révoque déjà toutes les sessions du compte ; ce filtre couvre celle qui
 * y a échappé, par exemple en pleine migration (ADR 0045), même sans version de mot de passe gravée (OAuth).
 *
 * <p>Créé par {@code SecurityConfig}, jamais déclaré comme composant : Spring Boot l'enregistrerait une seconde fois
 * comme filtre de servlet.
 */
public final class UnusableAccountFilter extends OncePerRequestFilter {

    private final UsableAccounts accounts;
    private final ApplicationEventPublisher events;

    public UnusableAccountFilter(UsableAccounts accounts, ApplicationEventPublisher events) {
        this.accounts = Objects.requireNonNull(accounts, "accounts");
        this.events = Objects.requireNonNull(events, "events");
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
        if (authentication != null
                && authentication.getPrincipal() instanceof SealPrincipal principal
                && !accounts.usable(principal.userId())) {
            HttpSession session = request.getSession(false);
            if (session != null) {
                String id = session.getId();
                session.invalidate();
                // TRN-12, ADR 0045 : les WebSockets de la session tombée se ferment aussitôt.
                events.publishEvent(new SessionsEndedEvent(Set.of(id)));
            }
            SecurityContextHolder.clearContext();
        }
        chain.doFilter(request, response);
    }
}

package fr.vlegall.seal.security.session;

import fr.vlegall.seal.common.UserId;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.servlet.http.HttpSession;
import java.time.Clock;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.OptionalLong;
import java.util.Set;
import java.util.function.Consumer;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.authority.FactorGrantedAuthority;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContext;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.core.context.SecurityContextHolderStrategy;
import org.springframework.security.web.authentication.session.CompositeSessionAuthenticationStrategy;
import org.springframework.security.web.authentication.session.SessionAuthenticationStrategy;
import org.springframework.security.web.context.HttpSessionSecurityContextRepository;
import org.springframework.security.web.context.SecurityContextRepository;
import org.springframework.security.web.csrf.CsrfAuthenticationStrategy;
import org.springframework.security.web.csrf.CsrfTokenRepository;
import org.springframework.stereotype.Component;

/**
 * Ouvre, élève et ferme les sessions (ADR 0007 point 2, ADR 0021). À chaque ouverture ou élévation : nouvel
 * identifiant de session contre la fixation (AUTH-23), ancien jeton CSRF retiré (le client recharge le sien par
 * {@code GET /api/v1/csrf}, AUTH-60), et contexte enregistré explicitement dans la session (AUTH-20). La fermeture
 * invalide la session en base et retire le jeton CSRF (AUTH-53).
 */
@Component
public final class SessionEstablisher {

    private final SecurityContextHolderStrategy holder = SecurityContextHolder.getContextHolderStrategy();
    private final SecurityContextRepository contexts = new HttpSessionSecurityContextRepository();
    private final SessionAuthenticationStrategy renewal;
    private final CsrfTokenRepository csrfTokens;
    private final Clock clock;
    private final CredentialVersions versions;
    private final List<SessionOpeningCleanup> cleanups;
    private final ApplicationEventPublisher events;
    /** AUTH-32, ADR 0045 : seule opération de la migration dont {@link #renew} a besoin. */
    private final Consumer<HttpServletRequest> anonymousMigration;

    public SessionEstablisher(
            CsrfTokenRepository csrfTokens,
            Clock clock,
            CredentialVersions versions,
            List<SessionOpeningCleanup> cleanups,
            ApplicationEventPublisher events,
            SessionMigration migration) {
        // AUTH-23, ADR 0045 : tout renommage est une migration, qui publie SessionFixationProtectionEvent, que
        // SessionRenewals traduit (TRN-12, ADR 0044).
        this.renewal = new CompositeSessionAuthenticationStrategy(
                List.of(migration, new CsrfAuthenticationStrategy(csrfTokens)));
        this.anonymousMigration = migration::migrate;
        this.csrfTokens = csrfTokens;
        this.clock = clock;
        this.versions = versions;
        this.cleanups = List.copyOf(cleanups);
        this.events = events;
    }

    /**
     * AUTH-20 : session d'une connexion, selon l'authentification rendue par l'{@code AuthenticationManager} : complète
     * pour un compte actif, restreinte sinon (AUTH-16). Le principal rendu est gardé tel quel, avec la version du mot de
     * passe vérifié (ADR 0023). Une authentification sans compte SEAL n'ouvre rien (échec fermé).
     */
    public Authentication open(Authentication authenticated, HttpServletRequest request, HttpServletResponse response) {
        if (!(authenticated.getPrincipal() instanceof SealPrincipal principal)) {
            throw new IllegalStateException("authentification sans compte SEAL");
        }
        boolean active = FullSessions.user(authenticated).isPresent();
        return establish(principal, active ? fullAuthorities() : restrictedAuthorities(), true, request, response);
    }

    /**
     * AUTH-53 : invalide la session en base, vide le contexte et retire le jeton CSRF. Spring Session expire alors le
     * cookie {@code __Host-seal_sid}. Sans session, seul le jeton CSRF est retiré.
     */
    public void close(HttpServletRequest request, HttpServletResponse response) {
        HttpSession session = request.getSession(false);
        if (session != null) {
            String id = session.getId();
            session.invalidate();
            // TRN-12, AUTH-53 : les WebSockets de cette session se ferment aussitôt (ADR 0043, point 5).
            events.publishEvent(new SessionsEndedEvent(Set.of(id)));
        }
        holder.clearContext();
        csrfTokens.saveToken(null, request, response);
    }

    /**
     * AUTH-16 : session restreinte, après l'inscription. Elle grave la version courante du mot de passe que le compte
     * vient de choisir : toute session d'un compte qui a un mot de passe est ainsi comparée (ADR 0023). La connexion
     * passe par {@link #open}, qui garde la version lue avec le haché vérifié.
     */
    public Authentication openRestricted(UserId user, HttpServletRequest request, HttpServletResponse response) {
        OptionalLong version = versions.current(user);
        SealPrincipal principal =
                version.isPresent() ? new SealPrincipal(user, version.getAsLong()) : new SealPrincipal(user);
        return establish(principal, restrictedAuthorities(), true, request, response);
    }

    /**
     * AUTH-30 : session d'une connexion OAuth, complète pour un compte actif, restreinte sinon (AUTH-16), avec le facteur
     * {@code AUTHORIZATION_CODE} daté (ADR 0032, point 6). Le principal n'a pas de version de mot de passe : aucune n'a
     * été vérifiée (ADR 0023).
     */
    public Authentication openWithAuthorizationCode(
            UserId user, boolean active, HttpServletRequest request, HttpServletResponse response) {
        return openWithAuthorizationCode(user, active, clock.instant(), request, response);
    }

    /**
     * ADR 0032, point 8 : comme {@link #openWithAuthorizationCode(UserId, boolean, HttpServletRequest,
     * HttpServletResponse)}, avec le facteur daté du retour du fournisseur, quand la session ne s'ouvre qu'au terme de
     * l'inscription OAuth.
     */
    public Authentication openWithAuthorizationCode(
            UserId user,
            boolean active,
            Instant factorIssuedAt,
            HttpServletRequest request,
            HttpServletResponse response) {
        GrantedAuthority account = new SimpleGrantedAuthority(
                active ? SealAuthorities.ACCOUNT_ACTIVE : SealAuthorities.ACCOUNT_PENDING_EMAIL);
        GrantedAuthority factor = FactorGrantedAuthority.withAuthority(SealAuthorities.FACTOR_AUTHORIZATION_CODE)
                .issuedAt(factorIssuedAt)
                .build();
        return establish(new SealPrincipal(user), List.of(account, factor), true, request, response);
    }

    /**
     * AUTH-32 : nouvel identifiant de session sans authentification, pour l'inscription OAuth en attente : la session
     * qui gardait la requête d'autorisation est migrée sous un nouvel identifiant (AUTH-23, ADR 0045), l'ancien jeton
     * CSRF est retiré (AUTH-60) et aucun contexte de sécurité n'y est écrit.
     */
    public void renew(HttpServletRequest request, HttpServletResponse response) {
        HttpSession previous = request.getSession(false);
        String previousId = previous == null ? null : previous.getId();
        // ADR 0045 : migration, comme tout renommage ; une requête concurrente ne ranime pas l'ancienne session.
        anonymousMigration.accept(request);
        holder.clearContext();
        // Un contexte vide retire de la session tout contexte qui s'y trouverait : l'attente reste anonyme.
        contexts.saveContext(holder.createEmptyContext(), request, response);
        csrfTokens.saveToken(null, request, response);
        if (previousId != null) {
            // TRN-12 : la session ne porte plus de compte ; ses WebSockets se ferment aussitôt.
            events.publishEvent(new SessionsEndedEvent(Set.of(previousId)));
        }
    }

    private List<GrantedAuthority> fullAuthorities() {
        return List.of(new SimpleGrantedAuthority(SealAuthorities.ACCOUNT_ACTIVE), passwordFactor());
    }

    private List<GrantedAuthority> restrictedAuthorities() {
        return List.of(new SimpleGrantedAuthority(SealAuthorities.ACCOUNT_PENDING_EMAIL), passwordFactor());
    }

    private GrantedAuthority passwordFactor() {
        return FactorGrantedAuthority.withAuthority(SealAuthorities.FACTOR_PASSWORD)
                .issuedAt(clock.instant())
                .build();
    }

    /**
     * AUTH-16 : la vérification réussie rend complète la session restreinte du même compte, qui garde ses facteurs et
     * leur date. Toute autre situation est une erreur de programmation : échec fermé.
     */
    public Authentication upgradeToFull(UserId user, HttpServletRequest request, HttpServletResponse response) {
        Authentication current = holder.getContext().getAuthentication();
        if (current == null
                || !(current.getPrincipal() instanceof SealPrincipal principal)
                || !principal.userId().equals(user)
                || current.getAuthorities().stream()
                        .noneMatch(a -> SealAuthorities.ACCOUNT_PENDING_EMAIL.equals(a.getAuthority()))) {
            throw new IllegalStateException("aucune session restreinte de ce compte à élever");
        }
        List<GrantedAuthority> authorities = new ArrayList<>();
        authorities.add(new SimpleGrantedAuthority(SealAuthorities.ACCOUNT_ACTIVE));
        current.getAuthorities().stream()
                .filter(FactorGrantedAuthority.class::isInstance)
                .forEach(authorities::add);
        return establish(principal, authorities, false, request, response);
    }

    /**
     * AUTH-55, ADR 0034 : ré-authentification d'une session complète. Le facteur donné est redaté à maintenant (ajouté
     * s'il manquait) ; le compte, la version du mot de passe et les autres facteurs restent tels quels. Comme à chaque
     * élévation, la session change d'identifiant et perd son jeton CSRF (AUTH-23, AUTH-60) : un cookie copié avant ne
     * profite pas du mode sudo. Sans session complète, rien n'est redaté (échec fermé).
     */
    public Authentication refreshFactor(
            String factorAuthority, HttpServletRequest request, HttpServletResponse response) {
        FullSession session = fullSession();
        return reestablish(session, session.principal(), factorAuthority, request, response);
    }

    /**
     * ACC-01, ADR 0023 et 0034 : la session qui vient de changer le mot de passe le garde. Elle porte la version désormais
     * en base, pour que le filtre des versions ne la ferme pas, et le facteur mot de passe redaté, puisque le mot de
     * passe actuel vient d'être vérifié ; elle change d'identifiant et perd son jeton CSRF, comme {@link
     * #refreshFactor}.
     */
    public Authentication passwordChanged(long version, HttpServletRequest request, HttpServletResponse response) {
        FullSession session = fullSession();
        return reestablish(
                session,
                new SealPrincipal(session.principal().userId(), version),
                SealAuthorities.FACTOR_PASSWORD,
                request,
                response);
    }

    /** Session complète en cours ; toute autre situation est une erreur de programmation (échec fermé). */
    private FullSession fullSession() {
        Authentication current = holder.getContext().getAuthentication();
        if (FullSessions.user(current).isEmpty()
                || current == null
                || !(current.getPrincipal() instanceof SealPrincipal principal)) {
            throw new IllegalStateException("aucune session complète à ré-authentifier");
        }
        return new FullSession(current, principal);
    }

    private record FullSession(Authentication authentication, SealPrincipal principal) {}

    /** Garde les droits de la session complète, redate le facteur donné, puis rétablit la session. */
    private Authentication reestablish(
            FullSession session,
            SealPrincipal principal,
            String factorAuthority,
            HttpServletRequest request,
            HttpServletResponse response) {
        List<GrantedAuthority> authorities = new ArrayList<>();
        session.authentication().getAuthorities().stream()
                .filter(authority -> !factorAuthority.equals(authority.getAuthority()))
                .forEach(authorities::add);
        authorities.add(FactorGrantedAuthority.withAuthority(factorAuthority)
                .issuedAt(clock.instant())
                .build());
        return establish(principal, authorities, false, request, response);
    }

    /** Facteurs obtenus par la session, sans leur préfixe : {@code ["PASSWORD"]} au lot 1 ({@code GET /me}). */
    public List<String> factors(Authentication authentication) {
        return authentication.getAuthorities().stream()
                .map(GrantedAuthority::getAuthority)
                .filter(authority -> authority != null && authority.startsWith(SealAuthorities.FACTOR_PREFIX))
                .map(authority -> authority.substring(SealAuthorities.FACTOR_PREFIX.length()))
                .sorted()
                .toList();
    }

    /**
     * @param newLineage vrai pour une ouverture (connexion, inscription, retour OAuth) : la session reçoit une lignée
     *     neuve (AUTH-54, ADR 0055) ; faux pour une élévation, qui garde celle que la migration a reportée
     */
    private Authentication establish(
            SealPrincipal principal,
            List<GrantedAuthority> authorities,
            boolean newLineage,
            HttpServletRequest request,
            HttpServletResponse response) {
        Authentication authentication = UsernamePasswordAuthenticationToken.authenticated(principal, null, authorities);
        renewal.onAuthentication(authentication, request, response);
        HttpSession session = request.getSession();
        if (newLineage || SessionLineage.of(session).isEmpty()) {
            session.setAttribute(SessionLineage.ATTRIBUTE, SessionLineage.start(request));
        }
        // ADR 0032, point 7 : la session ouverte ne garde ni départ OAuth ni inscription en attente.
        cleanups.forEach(cleanup -> cleanup.clean(request));
        SecurityContext context = holder.createEmptyContext();
        context.setAuthentication(authentication);
        holder.setContext(context);
        contexts.saveContext(context, request, response);
        return authentication;
    }
}

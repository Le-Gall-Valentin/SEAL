package fr.vlegall.seal.security;

import fr.vlegall.seal.common.SealProperties;
import fr.vlegall.seal.security.ratelimit.OAuthNavigationRateLimitFilter;
import fr.vlegall.seal.security.ratelimit.RateLimiter;
import fr.vlegall.seal.security.session.AbsoluteSessionTimeoutFilter;
import fr.vlegall.seal.security.session.CredentialVersionFilter;
import fr.vlegall.seal.security.session.CredentialVersions;
import fr.vlegall.seal.security.session.RevokedLineages;
import fr.vlegall.seal.security.session.SealAuthorities;
import fr.vlegall.seal.security.session.SessionLineageFilter;
import fr.vlegall.seal.security.session.TotpRequirement;
import fr.vlegall.seal.security.session.UnusableAccountFilter;
import fr.vlegall.seal.security.session.UsableAccounts;
import fr.vlegall.seal.security.web.ClientPageMatcher;
import fr.vlegall.seal.security.web.ClientRoutesController;
import fr.vlegall.seal.security.web.OAuthRoutes;
import fr.vlegall.seal.security.web.ProblemDetailsSecurityHandler;
import fr.vlegall.seal.security.web.RequestBodyLimitFilter;
import jakarta.servlet.DispatcherType;
import java.time.Clock;
import org.springframework.boot.web.servlet.FilterRegistrationBean;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.Ordered;
import org.springframework.http.HttpMethod;
import org.springframework.security.authorization.AuthenticatedAuthorizationManager;
import org.springframework.security.authorization.AuthorityAuthorizationManager;
import org.springframework.security.authorization.AuthorizationManagerFactory;
import org.springframework.security.authorization.AuthorizationManagers;
import org.springframework.security.authorization.DefaultAuthorizationManagerFactory;
import org.springframework.security.config.Customizer;
import org.springframework.security.config.ObjectPostProcessor;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity;
import org.springframework.security.config.annotation.web.configurers.LogoutConfigurer;
import org.springframework.security.config.annotation.web.configurers.RequestCacheConfigurer;
import org.springframework.security.config.annotation.web.configurers.oauth2.client.OAuth2LoginConfigurer;
import org.springframework.security.oauth2.client.web.OAuth2AuthorizationRequestRedirectFilter;
import org.springframework.security.oauth2.client.web.OAuth2LoginAuthenticationFilter;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.access.intercept.RequestAuthorizationContext;
import org.springframework.security.web.authentication.session.NullAuthenticatedSessionStrategy;
import org.springframework.security.web.context.RequestAttributeSecurityContextRepository;
import org.springframework.security.web.context.SecurityContextHolderFilter;
import org.springframework.security.web.csrf.CookieCsrfTokenRepository;
import org.springframework.security.web.csrf.CsrfTokenRepository;
import org.springframework.security.web.header.HeaderWriterFilter;
import org.springframework.security.web.header.writers.CrossOriginEmbedderPolicyHeaderWriter.CrossOriginEmbedderPolicy;
import org.springframework.security.web.header.writers.CrossOriginOpenerPolicyHeaderWriter.CrossOriginOpenerPolicy;
import org.springframework.security.web.header.writers.CrossOriginResourcePolicyHeaderWriter.CrossOriginResourcePolicy;
import org.springframework.security.web.header.writers.ReferrerPolicyHeaderWriter.ReferrerPolicy;
import org.springframework.security.web.servlet.util.matcher.PathPatternRequestMatcher;
import org.springframework.security.web.util.matcher.OrRequestMatcher;

/**
 * Chaîne de filtres de Spring Security : tout est refusé par défaut et ouvert route par route (A01), et chaque réponse
 * porte les en-têtes de la section 12.3 du CDC (TRN-20).
 */
@Configuration
@EnableWebSecurity
class SecurityConfig {

    // KEY-53, ADR 0059 : la caméra, pour lire le QR d'une empreinte, à SEAL seul ; le reste fermé.
    static final String PERMISSIONS_POLICY = "camera=(self), microphone=(), geolocation=(), payment=(), usb=()";

    /**
     * SEC-01, A06 : 16 Kio au plus pour un corps sous {@code /api/v1/auth/} (ADR 0019, point 5), sous
     * {@code /api/v1/account/}, qui reçoit aussi des mots de passe (ADR 0034), sous les routes des amis (ADR 0037,
     * point 10) et sous {@code /api/v1/conversations/} (ADR 0039, point 1).
     */
    static final int SMALL_BODY_LIMIT = 16 * 1024;

    /** SEC-01, A06 : 64 Kio au plus pour un corps sous {@code /api/v1/keys/}, coffre compris (ADR 0025, point 6). */
    static final int KEYS_BODY_LIMIT = 64 * 1024;

    /**
     * TRN-20, TRN-21 : aucune ressource tierce, aucun script ni style en ligne. TRN-22 (ADR 0057, décision 2) : Trusted
     * Types appliqué, après une suite de bout en bout sans violation sous le mode rapport ; aucune politique ne peut être
     * créée ({@code trusted-types 'none'}, décision 10) : un script injecté ne neutralise pas Trusted Types par une politique
     * {@code default}.
     */
    static String contentSecurityPolicy(SealProperties seal) {
        return "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; "
                + "font-src 'self'; connect-src 'self' " + seal.webSocketOrigin() + "; manifest-src 'self'; "
                + "base-uri 'none'; form-action 'self'; frame-ancestors 'none'; object-src 'none'; "
                + "require-trusted-types-for 'script'; trusted-types 'none'";
    }

    /** TRN-20 : en-têtes de la section 12.3 sur les réponses du dispatch d'erreur (ADR 0014, point 1). */
    @Bean
    FilterRegistrationBean<ErrorDispatchHeadersFilter> errorDispatchHeadersFilter(SealProperties seal) {
        FilterRegistrationBean<ErrorDispatchHeadersFilter> registration =
                new FilterRegistrationBean<>(new ErrorDispatchHeadersFilter(seal));
        registration.setDispatcherTypes(DispatcherType.ERROR);
        registration.setOrder(Ordered.HIGHEST_PRECEDENCE + 1);
        return registration;
    }

    /**
     * AUTH-60 : cookie {@code XSRF-TOKEN} lisible par le client, celui que {@code csrf.spa()} installerait ; déclaré en
     * bean pour que {@code SessionEstablisher} retire l'ancien jeton à l'ouverture d'une session. {@code SameSite=Lax},
     * comme {@code __Host-seal_sid} (AUTH-51, QA-09, ADR 0058).
     */
    @Bean
    CsrfTokenRepository csrfTokenRepository() {
        CookieCsrfTokenRepository repository = CookieCsrfTokenRepository.withHttpOnlyFalse();
        repository.setCookieCustomizer(cookie -> cookie.sameSite("Lax"));
        return repository;
    }

    /**
     * AUTH-24, ADR 0055 (décision 3) : MFA de Spring Security 7. Toute règle construite par la fabrique
     * ({@code hasAuthority}, {@code authenticated}, {@code anonymous}) exige aussi le facteur TOTP d'un compte au TOTP
     * actif ; {@code permitAll} n'est pas concerné. Les exceptions ({@code login/totp}, {@code logout}) sont écrites sans
     * la fabrique, et les règles écrites à la main l'ajoutent par {@link TotpRequirement}.
     */
    @Bean
    AuthorizationManagerFactory<RequestAuthorizationContext> authorizationManagerFactory(TotpRequirement totp) {
        DefaultAuthorizationManagerFactory<RequestAuthorizationContext> factory =
                new DefaultAuthorizationManagerFactory<>();
        factory.setAdditionalAuthorization(totp);
        return factory;
    }

    @Bean
    SecurityFilterChain securityFilterChain(
            HttpSecurity http,
            SealProperties seal,
            ProblemDetailsSecurityHandler problemDetails,
            Clock clock,
            CsrfTokenRepository csrfTokens,
            CredentialVersions credentialVersions,
            Customizer<OAuth2LoginConfigurer<HttpSecurity>> oauthLogin,
            RateLimiter limiter,
            ApplicationEventPublisher events,
            TotpRequirement totp,
            RevokedLineages revokedLineages,
            UsableAccounts usableAccounts,
            ClientPageMatcher clientPages) {
        http.authorizeHttpRequests(requests -> requests
                        // Le client React compilé, servi par Spring sur l'origine unique (TRN-02).
                        .requestMatchers(HttpMethod.GET, "/", "/index.html", "/assets/**", "/favicon.svg")
                        .permitAll()
                        // TRN-02, ADR 0024 (point 5) : adresses des écrans, qui renvoient ce même client.
                        .requestMatchers(HttpMethod.GET, ClientRoutesController.PATHS.toArray(String[]::new))
                        .permitAll()
                        // ADR 0061 (décision 5) : toute autre adresse de page rend le même client, sans donnée ; jamais
                        // l'API, un fichier ou l'administration (ClientPages).
                        .requestMatchers(clientPages)
                        .permitAll()
                        // AUTH-60 : jeton CSRF rechargé par le client.
                        .requestMatchers(HttpMethod.GET, "/api/v1/csrf")
                        .permitAll()
                        // TRN-11, ADR 0043 : la poignée de main de /ws est jugée par FullSessionHandshakeInterceptor
                        // (session complète, Origin exigé), qui refuse en 403 et jamais en 401.
                        .requestMatchers(HttpMethod.GET, "/ws")
                        .permitAll()
                        // AUTH-35, OPS-03 : fournisseurs OAuth configurés, pour l'anonyme (écrans de connexion) ou la
                        // session complète ; jamais la session restreinte (AUTH-16).
                        .requestMatchers(HttpMethod.GET, "/api/v1/auth/providers")
                        .access(AuthorizationManagers.allOf(
                                totp,
                                AuthorizationManagers.anyOf(
                                        AuthenticatedAuthorizationManager.anonymous(),
                                        AuthorityAuthorizationManager.hasAuthority(SealAuthorities.ACCOUNT_ACTIVE))))
                        // AUTH-30 : départ et retour OAuth, pour l'anonyme (connexion, ADR 0032) ou la session complète
                        // (ré-authentification, AUTH-55, ADR 0034). Les filtres de Spring passent avant cette règle :
                        // le départ d'une session restreinte n'est pas résolu et tombe ici, et le dépôt des requêtes
                        // d'autorisation ne rend un retour qu'à la session qui l'a demandé (point 7).
                        .requestMatchers(
                                HttpMethod.GET, OAuthRoutes.AUTHORIZATION_BASE + "/*", OAuthRoutes.CALLBACK_BASE + "/*")
                        .access(AuthorizationManagers.allOf(
                                totp,
                                AuthorizationManagers.anyOf(
                                        AuthenticatedAuthorizationManager.anonymous(),
                                        AuthorityAuthorizationManager.hasAuthority(SealAuthorities.ACCOUNT_ACTIVE))))
                        // AUTH-32 : inscription OAuth en attente, dans une session non authentifiée (ADR 0032).
                        .requestMatchers(HttpMethod.GET, "/api/v1/auth/oauth/pending")
                        .anonymous()
                        .requestMatchers(HttpMethod.POST, "/api/v1/auth/oauth/complete")
                        .anonymous()
                        // AUTH-16 : toute session, restreinte ou complète, lit son compte ; l'anonyme reçoit 401.
                        .requestMatchers(HttpMethod.GET, "/api/v1/auth/me")
                        .authenticated()
                        // ADR 0019, ADR 0021, ADR 0022 : inscription, connexion et mot de passe oublié réservés aux
                        // anonymes ; une session reçoit 403.
                        .requestMatchers(
                                HttpMethod.POST,
                                "/api/v1/auth/register",
                                "/api/v1/auth/login",
                                "/api/v1/auth/password-reset/request",
                                "/api/v1/auth/password-reset/inspect",
                                "/api/v1/auth/password-reset/confirm")
                        .anonymous()
                        // AUTH-53 : déconnexion ouverte à toute session, restreinte ou complète (AUTH-16), même en
                        // attente du TOTP (AUTH-24, ADR 0055) : écrite sans la fabrique.
                        .requestMatchers(HttpMethod.POST, "/api/v1/auth/logout")
                        .access(AuthenticatedAuthorizationManager.authenticated())
                        // AUTH-24, ADR 0055 : second facteur, pour la session complète qui l'attend ; écrite sans la
                        // fabrique, seule API qu'elle atteint encore (avec logout et GET /csrf).
                        .requestMatchers(HttpMethod.POST, "/api/v1/auth/login/totp")
                        .access(AuthorityAuthorizationManager.hasAuthority(SealAuthorities.ACCOUNT_ACTIVE))
                        // AUTH-05 : anonyme (formulaire d'inscription) ou session complète ; jamais restreinte
                        // (AUTH-16).
                        .requestMatchers(HttpMethod.GET, "/api/v1/auth/username-availability")
                        .access(AuthorizationManagers.allOf(
                                totp,
                                AuthorizationManagers.anyOf(
                                        AuthenticatedAuthorizationManager.anonymous(),
                                        AuthorityAuthorizationManager.hasAuthority(SealAuthorities.ACCOUNT_ACTIVE))))
                        // AUTH-16, AUTH-17 : vérification, renvoi et changement, pour la seule session restreinte.
                        .requestMatchers(
                                HttpMethod.POST,
                                "/api/v1/auth/verify-email",
                                "/api/v1/auth/verify-email/resend",
                                "/api/v1/auth/verify-email/change")
                        .hasAuthority(SealAuthorities.ACCOUNT_PENDING_EMAIL)
                        // AUTH-55, ADR 0034 : ré-authentification, pour la seule session complète (AUTH-16).
                        .requestMatchers(HttpMethod.POST, "/api/v1/auth/reauth")
                        .hasAuthority(SealAuthorities.ACCOUNT_ACTIVE)
                        // ACC-03, ADR 0034 : paramètres du compte, pour la seule session complète (AUTH-16).
                        .requestMatchers(HttpMethod.PATCH, "/api/v1/account/profile")
                        .hasAuthority(SealAuthorities.ACCOUNT_ACTIVE)
                        // AUTH-55, ADR 0035 (point 2) : méthodes de connexion du compte, pour la seule session
                        // complète.
                        .requestMatchers(HttpMethod.GET, "/api/v1/account/identities")
                        .hasAuthority(SealAuthorities.ACCOUNT_ACTIVE)
                        // ACC-04, ADR 0055 : lier et délier, pour la seule session complète ; le mode sudo est vérifié
                        // par les handlers (SEC-03).
                        .requestMatchers(HttpMethod.POST, "/api/v1/account/identities/*/link")
                        .hasAuthority(SealAuthorities.ACCOUNT_ACTIVE)
                        .requestMatchers(HttpMethod.DELETE, "/api/v1/account/identities/*")
                        .hasAuthority(SealAuthorities.ACCOUNT_ACTIVE)
                        // AUTH-40 à AUTH-44, ADR 0055 : TOTP du compte, pour la seule session complète ; le mode sudo
                        // est
                        // vérifié par les handlers (SEC-03).
                        .requestMatchers(
                                HttpMethod.POST,
                                "/api/v1/account/totp/setup",
                                "/api/v1/account/totp/enable",
                                "/api/v1/account/totp/disable",
                                "/api/v1/account/totp/recovery-codes")
                        .hasAuthority(SealAuthorities.ACCOUNT_ACTIVE)
                        // ACC-07, ADR 0055 : suppression du compte, pour la seule session complète ; le mode sudo est
                        // vérifié par le handler (SEC-03).
                        .requestMatchers(HttpMethod.DELETE, "/api/v1/account")
                        .hasAuthority(SealAuthorities.ACCOUNT_ACTIVE)
                        // ACC-05, ACC-06, ADR 0056 : préférences et confidentialité, pour la seule session complète.
                        .requestMatchers(HttpMethod.GET, "/api/v1/account/preferences", "/api/v1/account/privacy")
                        .hasAuthority(SealAuthorities.ACCOUNT_ACTIVE)
                        .requestMatchers(HttpMethod.PUT, "/api/v1/account/preferences", "/api/v1/account/privacy")
                        .hasAuthority(SealAuthorities.ACCOUNT_ACTIVE)
                        // FRD-12, ADR 0056 : blocages du compte, pour la seule session complète.
                        .requestMatchers(HttpMethod.GET, "/api/v1/account/blocks")
                        .hasAuthority(SealAuthorities.ACCOUNT_ACTIVE)
                        .requestMatchers(HttpMethod.POST, "/api/v1/account/blocks")
                        .hasAuthority(SealAuthorities.ACCOUNT_ACTIVE)
                        .requestMatchers(HttpMethod.DELETE, "/api/v1/account/blocks/*")
                        .hasAuthority(SealAuthorities.ACCOUNT_ACTIVE)
                        // ACC-08, ADR 0058 : journal de sécurité du compte, pour la seule session complète.
                        .requestMatchers(HttpMethod.GET, "/api/v1/account/security-events")
                        .hasAuthority(SealAuthorities.ACCOUNT_ACTIVE)
                        // AUTH-54, ADR 0055 : sessions du compte, pour la seule session complète.
                        .requestMatchers(HttpMethod.GET, "/api/v1/account/sessions")
                        .hasAuthority(SealAuthorities.ACCOUNT_ACTIVE)
                        .requestMatchers(HttpMethod.DELETE, "/api/v1/account/sessions", "/api/v1/account/sessions/*")
                        .hasAuthority(SealAuthorities.ACCOUNT_ACTIVE)
                        // ACC-01, ADR 0034 : changement du mot de passe, pour la seule session complète.
                        .requestMatchers(HttpMethod.POST, "/api/v1/account/password")
                        .hasAuthority(SealAuthorities.ACCOUNT_ACTIVE)
                        // ACC-02, ADR 0034 : changement du courriel, pour la seule session complète ; le mode sudo est
                        // vérifié par le contrôleur et par le handler (SEC-03).
                        .requestMatchers(HttpMethod.POST, "/api/v1/account/email", "/api/v1/account/email/confirm")
                        .hasAuthority(SealAuthorities.ACCOUNT_ACTIVE)
                        // Section 14.4, ADR 0037 (point 7) : amis et invitations, pour la seule session complète ; le
                        // contrôle d'appartenance est fait par chaque handler (SEC-03).
                        .requestMatchers(HttpMethod.GET, "/api/v1/friends", "/api/v1/friend-requests")
                        .hasAuthority(SealAuthorities.ACCOUNT_ACTIVE)
                        .requestMatchers(
                                HttpMethod.POST,
                                "/api/v1/friend-requests",
                                "/api/v1/friend-requests/*/accept",
                                "/api/v1/friend-requests/*/decline")
                        .hasAuthority(SealAuthorities.ACCOUNT_ACTIVE)
                        .requestMatchers(HttpMethod.DELETE, "/api/v1/friends/*", "/api/v1/friend-requests/*")
                        .hasAuthority(SealAuthorities.ACCOUNT_ACTIVE)
                        // Section 14.5, ADR 0039, ADR 0046 : conversations, historique et pointeur de lecture, pour la
                        // seule session complète ; l'appartenance est contrôlée par chaque handler (CNV-06, SEC-03).
                        // GRP-12, ADR 0051 (décision 5) : le journal signé d'un groupe.
                        .requestMatchers(
                                HttpMethod.GET,
                                "/api/v1/conversations",
                                "/api/v1/conversations/*",
                                "/api/v1/conversations/*/messages",
                                "/api/v1/conversations/*/ops")
                        .hasAuthority(SealAuthorities.ACCOUNT_ACTIVE)
                        // NR-05, ADR 0049 (décision 13) : accusés d'un message, pour son émetteur seul.
                        .requestMatchers(HttpMethod.GET, "/api/v1/messages/*/receipts")
                        .hasAuthority(SealAuthorities.ACCOUNT_ACTIVE)
                        .requestMatchers(
                                HttpMethod.POST,
                                "/api/v1/conversations/direct",
                                "/api/v1/conversations/group",
                                "/api/v1/conversations/*/members",
                                "/api/v1/conversations/*/leave",
                                "/api/v1/conversations/*/read")
                        .hasAuthority(SealAuthorities.ACCOUNT_ACTIVE)
                        .requestMatchers(HttpMethod.DELETE, "/api/v1/conversations/*/members/*")
                        .hasAuthority(SealAuthorities.ACCOUNT_ACTIVE)
                        .requestMatchers(HttpMethod.PATCH, "/api/v1/conversations/*")
                        .hasAuthority(SealAuthorities.ACCOUNT_ACTIVE)
                        // KEY-10, KEY-11, ADR 0025 (point 9) : clé de l'Autorité, pour la seule session complète.
                        .requestMatchers(HttpMethod.GET, "/api/v1/pki/ca")
                        .hasAuthority(SealAuthorities.ACCOUNT_ACTIVE)
                        // KEY-13, ADR 0049 (décision 7) : liste de révocation, session complète comme /pki/ca.
                        .requestMatchers(HttpMethod.GET, "/api/v1/pki/crl")
                        .hasAuthority(SealAuthorities.ACCOUNT_ACTIVE)
                        // KEY-15, ADR 0059 : journal de transparence, session complète comme /pki/ca.
                        .requestMatchers(HttpMethod.GET, "/api/v1/pki/log/*")
                        .hasAuthority(SealAuthorities.ACCOUNT_ACTIVE)
                        // KEY-03, KEY-04, ADR 0025 (point 9) : défi et publication de l'identité, session complète.
                        .requestMatchers(HttpMethod.POST, "/api/v1/keys/challenge")
                        .hasAuthority(SealAuthorities.ACCOUNT_ACTIVE)
                        .requestMatchers(HttpMethod.PUT, "/api/v1/keys/identity")
                        .hasAuthority(SealAuthorities.ACCOUNT_ACTIVE)
                        // KEY-34, ADR 0036 : réinitialisation de l'identité, session complète ; le mode sudo est
                        // vérifié par le handler (SEC-03).
                        .requestMatchers(HttpMethod.POST, "/api/v1/keys/identity/reset")
                        .hasAuthority(SealAuthorities.ACCOUNT_ACTIVE)
                        // KEY-05, KEY-32, KEY-33 : sous-clés et coffre du compte, session complète.
                        .requestMatchers(HttpMethod.POST, "/api/v1/keys/subkeys")
                        .hasAuthority(SealAuthorities.ACCOUNT_ACTIVE)
                        .requestMatchers(HttpMethod.GET, "/api/v1/keys/vault")
                        .hasAuthority(SealAuthorities.ACCOUNT_ACTIVE)
                        .requestMatchers(HttpMethod.PUT, "/api/v1/keys/vault")
                        .hasAuthority(SealAuthorities.ACCOUNT_ACTIVE)
                        // KEY-35, ADR 0054 (décision 2) : régénération de la clé de récupération, session complète ;
                        // le mode sudo est vérifié par le handler (SEC-03).
                        .requestMatchers(HttpMethod.PUT, "/api/v1/keys/vault/recovery")
                        .hasAuthority(SealAuthorities.ACCOUNT_ACTIVE)
                        // KEY-33, API-02 : certificat et sous-clés valides d'un compte, lus par lui-même, un ami ou un
                        // membre d'un groupe commun (ADR 0029, point 4 ; ADR 0037 et 0039, point 7), session complète ;
                        // contrôle dans le handler.
                        .requestMatchers(HttpMethod.GET, "/api/v1/users/*/keys")
                        .hasAuthority(SealAuthorities.ACCOUNT_ACTIVE)
                        // 14.3, ADR 0043 (point 10), ADR 0046 (point 5) : certificat par numéro de série, session
                        // complète ; l'appelant ou ses correspondants, contrôle dans le handler.
                        .requestMatchers(HttpMethod.GET, "/api/v1/keys/certificates/*")
                        .hasAuthority(SealAuthorities.ACCOUNT_ACTIVE)
                        // API-03, ADR 0057 (décisions 5 et 13) : spécification OpenAPI, pour la session complète ;
                        // la route n'existe qu'en développement (springdoc.api-docs.enabled) : ailleurs, 401 sans
                        // session et 404 avec.
                        .requestMatchers(HttpMethod.GET, "/v3/api-docs", "/v3/api-docs/**")
                        .hasAuthority(SealAuthorities.ACCOUNT_ACTIVE)
                        .requestMatchers("/error")
                        .permitAll()
                        // Sonde de santé du conteneur, sur le port de gestion interne (A02).
                        .requestMatchers(HttpMethod.GET, "/actuator/health")
                        .permitAll()
                        .anyRequest()
                        .denyAll())
                // AUTH-60 : cookie XSRF-TOKEN lisible par le client, renvoyé dans l'en-tête X-XSRF-TOKEN.
                .csrf(csrf -> csrf.spa().csrfTokenRepository(csrfTokens))
                // QA-05 : 401 sans session, 403 sans jeton CSRF ou sans droit, en Problem Details.
                .exceptionHandling(exceptions ->
                        exceptions.authenticationEntryPoint(problemDetails).accessDeniedHandler(problemDetails))
                // Une requête anonyme refusée ne doit pas créer de session pour mémoriser son URL : sinon n'importe
                // qui remplirait la table des sessions.
                .requestCache(RequestCacheConfigurer::disable)
                // AUTH-30 à AUTH-33 : connexion OAuth. Aucune page de connexion générée (A02) ; le filtre de Spring
                // n'enregistre rien dans la session : seul SessionEstablisher y écrit le contexte SEAL (ADR 0032).
                .oauth2Login(login -> {
                    login.loginPage(ClientRoutesController.LOGIN);
                    oauthLogin.customize(login);
                    // Spring remplace le dépôt du filtre par celui de la session au moment de le configurer ; le
                    // post-traitement passe après : l'authentification de Spring ne vit que le temps de la requête.
                    login.withObjectPostProcessor(new ObjectPostProcessor<OAuth2LoginAuthenticationFilter>() {
                        @Override
                        public <O extends OAuth2LoginAuthenticationFilter> O postProcess(O filter) {
                            filter.setSecurityContextRepository(new RequestAttributeSecurityContextRepository());
                            // AUTH-23, ADR 0045 (point 2) : le filtre ne renomme pas la session. SessionEstablisher la
                            // migre, une seule fois et en dernier, si SEAL accepte l'authentification ; un refus la
                            // laisse intacte.
                            filter.setSessionAuthenticationStrategy(new NullAuthenticatedSessionStrategy());
                            return filter;
                        }
                    });
                })
                // SEC-10, ADR 0032 : départs et retours OAuth limités par IP, avant les filtres de Spring.
                .addFilterBefore(
                        new OAuthNavigationRateLimitFilter(limiter), OAuth2AuthorizationRequestRedirectFilter.class)
                // A01 : pas de /logout implicite ; la déconnexion est POST /api/v1/auth/logout (AUTH-53).
                .logout(LogoutConfigurer::disable)
                // AUTH-52 : la session de plus de 12 heures est invalidée avant de charger le contexte de sécurité.
                .addFilterBefore(
                        new AbsoluteSessionTimeoutFilter(clock, seal.session().absoluteTimeout(), events),
                        SecurityContextHolderFilter.class)
                // AUTH-70, ADR 0023 : une session ouverte avec une version périmée du mot de passe tombe, juste après
                // le chargement du contexte de sécurité.
                .addFilterAfter(
                        new CredentialVersionFilter(credentialVersions, events), SecurityContextHolderFilter.class)
                // AUTH-54, ADR 0055 : une session d'une lignée révoquée ou déconnectée tombe de même, juste après.
                .addFilterAfter(new SessionLineageFilter(revokedLineages, events), SecurityContextHolderFilter.class)
                // ACC-07, ADR 0055 (décision 14) : une session d'un compte supprimé tombe de même.
                .addFilterAfter(new UnusableAccountFilter(usableAccounts, events), SecurityContextHolderFilter.class)
                // SEC-01 : corps borné avant toute lecture par la chaîne (jeton CSRF de formulaire compris), après les
                // en-têtes, que le refus porte aussi. FormContentFilter, placé avant, est désactivé (application.yaml).
                .addFilterAfter(
                        new RequestBodyLimitFilter(
                                // ADR 0037 (point 10) et ADR 0039 (point 1) : même borne pour les amis et les
                                // conversations.
                                new OrRequestMatcher(
                                        PathPatternRequestMatcher.withDefaults().matcher("/api/v1/auth/**"),
                                        PathPatternRequestMatcher.withDefaults().matcher("/api/v1/account/**"),
                                        PathPatternRequestMatcher.withDefaults().matcher("/api/v1/friend-requests/**"),
                                        PathPatternRequestMatcher.withDefaults().matcher("/api/v1/friends/**"),
                                        PathPatternRequestMatcher.withDefaults().matcher("/api/v1/conversations/**")),
                                SMALL_BODY_LIMIT,
                                problemDetails::rejectTooLarge),
                        HeaderWriterFilter.class)
                // Chemins disjoints : chaque requête ne passe que par le filtre de sa limite.
                .addFilterAfter(
                        new RequestBodyLimitFilter(
                                PathPatternRequestMatcher.withDefaults().matcher("/api/v1/keys/**"),
                                KEYS_BODY_LIMIT,
                                problemDetails::rejectTooLarge),
                        HeaderWriterFilter.class)
                .headers(headers -> headers.contentSecurityPolicy(
                                csp -> csp.policyDirectives(contentSecurityPolicy(seal)))
                        // TRN-03 : sans includeSubDomains, pour ne pas imposer HTTPS aux autres services locaux.
                        .httpStrictTransportSecurity(hsts -> hsts.includeSubDomains(false)
                                .maxAgeInSeconds(seal.security().hstsMaxAge().toSeconds()))
                        .referrerPolicy(referrer -> referrer.policy(ReferrerPolicy.NO_REFERRER))
                        .permissionsPolicyHeader(permissions -> permissions.policy(PERMISSIONS_POLICY))
                        .crossOriginOpenerPolicy(coop -> coop.policy(CrossOriginOpenerPolicy.SAME_ORIGIN))
                        .crossOriginResourcePolicy(corp -> corp.policy(CrossOriginResourcePolicy.SAME_ORIGIN))
                        // QA-09, ADR 0058 : aucune ressource tierce (TRN-21), COOP et COEP isolent la page.
                        .crossOriginEmbedderPolicy(coep -> coep.policy(CrossOriginEmbedderPolicy.REQUIRE_CORP))
                        .frameOptions(frame -> frame.deny()));
        return http.build();
    }
}

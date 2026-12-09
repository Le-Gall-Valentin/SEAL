package fr.vlegall.seal.security.session;

import java.util.List;
import java.util.function.Supplier;
import org.jspecify.annotations.Nullable;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.authorization.AuthorizationDecision;
import org.springframework.security.authorization.AuthorizationDeniedException;
import org.springframework.security.authorization.AuthorizationManager;
import org.springframework.security.authorization.AuthorizationResult;
import org.springframework.security.authorization.FactorAuthorizationDecision;
import org.springframework.security.authorization.RequiredFactor;
import org.springframework.security.authorization.RequiredFactorError;
import org.springframework.security.core.Authentication;
import org.springframework.security.web.access.intercept.RequestAuthorizationContext;
import org.springframework.stereotype.Component;

/**
 * AUTH-24, ADR 0055 (décision 3) : MFA de Spring Security 7, conditionnel. Une session d'un compte au TOTP actif doit
 * porter le facteur {@link SealAuthorities#FACTOR_TOTP} ; sinon le refus est une {@link FactorAuthorizationDecision}, que
 * {@code ProblemDetailsSecurityHandler} rend en 403 {@code MFA_REQUIRED}. Appliquée à toute règle d'autorisation par
 * {@code SecurityConfig} ({@code setAdditionalAuthorization}), sauf {@code login/totp}, {@code logout} et
 * {@code GET /csrf} ; la poignée de main {@code /ws} la consulte aussi.
 */
@Component
public final class TotpRequirement implements AuthorizationManager<RequestAuthorizationContext> {

    private static final RequiredFactor TOTP =
            RequiredFactor.withAuthority(SealAuthorities.FACTOR_TOTP).build();

    private static final AuthorizationDecision GRANTED = new AuthorizationDecision(true);

    private final SecondFactorRequirements requirements;

    public TotpRequirement(SecondFactorRequirements requirements) {
        this.requirements = requirements;
    }

    @Override
    public AuthorizationResult authorize(
            Supplier<? extends @Nullable Authentication> authentication, RequestAuthorizationContext context) {
        return awaitsTotp(authentication.get())
                ? new FactorAuthorizationDecision(List.of(RequiredFactorError.createMissing(TOTP)))
                : GRANTED;
    }

    /**
     * Vrai pour la session d'un compte au TOTP actif qui n'a pas encore donné le code ; faux pour l'anonyme, qui reste
     * jugé par la règle de la route.
     */
    public boolean awaitsTotp(@Nullable Authentication authentication) {
        return authentication != null
                && authentication.isAuthenticated()
                && authentication.getPrincipal() instanceof SealPrincipal principal
                && authentication.getAuthorities().stream()
                        .noneMatch(authority -> SealAuthorities.FACTOR_TOTP.equals(authority.getAuthority()))
                && requirements.requiresTotp(principal.userId());
    }

    /** Vrai si le refus vient de l'absence du facteur TOTP. */
    public static boolean missingIn(AccessDeniedException exception) {
        return exception instanceof AuthorizationDeniedException denied
                && denied.getAuthorizationResult() instanceof FactorAuthorizationDecision factors
                && factors.getFactorErrors().stream()
                        .anyMatch(error -> SealAuthorities.FACTOR_TOTP.equals(
                                error.getRequiredFactor().getAuthority()));
    }
}

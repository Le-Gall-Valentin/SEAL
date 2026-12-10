package fr.vlegall.seal.security.session;

import java.time.Instant;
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
import org.springframework.security.core.authority.FactorGrantedAuthority;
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
     * Vrai pour la session d'un compte au TOTP actif qui n'a pas donné de code depuis l'activation en cours ; faux pour
     * l'anonyme, qui reste jugé par la règle de la route. ADR 0055 (décision 14) : un facteur TOTP émis avant cette
     * activation, ou sans date, ne compte pas ; après une réactivation, les autres sessions repassent par
     * Verification-2FA.
     */
    public boolean awaitsTotp(@Nullable Authentication authentication) {
        if (authentication == null
                || !authentication.isAuthenticated()
                || !(authentication.getPrincipal() instanceof SealPrincipal principal)) {
            return false;
        }
        return requirements
                .totpEnabledAt(principal.userId())
                .map(enabledAt -> !hasTotpFactorSince(authentication, enabledAt))
                .orElse(false);
    }

    private static boolean hasTotpFactorSince(Authentication authentication, Instant enabledAt) {
        return authentication.getAuthorities().stream()
                .filter(FactorGrantedAuthority.class::isInstance)
                .map(FactorGrantedAuthority.class::cast)
                .anyMatch(factor -> SealAuthorities.FACTOR_TOTP.equals(factor.getAuthority())
                        && !factor.getIssuedAt().isBefore(enabledAt));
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

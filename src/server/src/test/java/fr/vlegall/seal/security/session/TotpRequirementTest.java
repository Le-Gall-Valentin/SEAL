package fr.vlegall.seal.security.session;

import static org.assertj.core.api.Assertions.assertThat;

import fr.vlegall.seal.common.UserId;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.authority.FactorGrantedAuthority;
import org.springframework.security.core.authority.SimpleGrantedAuthority;

class TotpRequirementTest {

    private static final Instant ENABLED_AT = Instant.parse("2026-12-10T12:00:00Z");
    private static final UserId USER = new UserId(UUID.fromString("0190f1d2-7e3a-7b4c-8d5e-6f7a8b9c0d1e"));

    private final TotpRequirement active = new TotpRequirement(user -> Optional.of(ENABLED_AT));
    private final TotpRequirement none = new TotpRequirement(user -> Optional.empty());

    private static GrantedAuthority totp(Instant issuedAt) {
        return FactorGrantedAuthority.withAuthority(SealAuthorities.FACTOR_TOTP)
                .issuedAt(issuedAt)
                .build();
    }

    private static Authentication session(GrantedAuthority... factors) {
        List<GrantedAuthority> authorities = new ArrayList<>();
        authorities.add(new SimpleGrantedAuthority(SealAuthorities.ACCOUNT_ACTIVE));
        authorities.addAll(List.of(factors));
        return UsernamePasswordAuthenticationToken.authenticated(new SealPrincipal(USER, 1L), null, authorities);
    }

    @Test
    @DisplayName("AUTH-24 : sans facteur TOTP, la session d'un compte au TOTP actif l'attend ; sans TOTP actif, non")
    void auth24WithoutFactorAwaitsTotp() {
        assertThat(active.awaitsTotp(session())).isTrue();
        assertThat(none.awaitsTotp(session())).isFalse();
        assertThat(active.awaitsTotp(null)).isFalse();
    }

    @Test
    @DisplayName("AUTH-24, ADR 0055 (décision 14) : un facteur émis depuis l'activation suffit, un plus ancien non")
    void auth24FactorMustFollowTheActivation() {
        assertThat(active.awaitsTotp(session(totp(ENABLED_AT)))).isFalse();
        assertThat(active.awaitsTotp(session(totp(ENABLED_AT.plusSeconds(1))))).isFalse();
        assertThat(active.awaitsTotp(session(totp(ENABLED_AT.minusMillis(1))))).isTrue();
    }

    @Test
    @DisplayName("AUTH-24, ADR 0055 (décision 14) : une autorité TOTP sans date ne compte pas (échec fermé)")
    void auth24UndatedTotpAuthorityDoesNotCount() {
        assertThat(active.awaitsTotp(session(new SimpleGrantedAuthority(SealAuthorities.FACTOR_TOTP))))
                .isTrue();
    }
}

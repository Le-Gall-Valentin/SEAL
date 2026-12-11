package fr.vlegall.seal.identity.infrastructure.web;

import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.identity.application.port.in.AccountPrivacyUseCase;
import fr.vlegall.seal.identity.infrastructure.web.dto.PrivacyBody;
import fr.vlegall.seal.security.web.CurrentUser;
import jakarta.validation.Valid;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * Confidentialité du compte (ACC-06), section 14.2 du CDC et ADR 0056 (décision 3) : {@code GET} rend l'objet complet,
 * défauts compris ; {@code PUT} le remplace en entier. Session complète seulement ({@code SecurityConfig}) ; le handler
 * vérifie à nouveau l'état du compte (SEC-03).
 */
@RestController
@RequestMapping("/api/v1/account/privacy")
public class AccountPrivacyController {

    private final AccountPrivacyUseCase privacy;

    public AccountPrivacyController(AccountPrivacyUseCase privacy) {
        this.privacy = privacy;
    }

    @GetMapping
    public PrivacyBody privacy(@CurrentUser UserId user) {
        return PrivacyBody.of(privacy.privacy(user));
    }

    @PutMapping
    public PrivacyBody replace(@CurrentUser UserId user, @Valid @RequestBody PrivacyBody body) {
        return PrivacyBody.of(privacy.change(user, body.toPrivacy()));
    }
}

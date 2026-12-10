package fr.vlegall.seal.identity.infrastructure.web;

import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.identity.application.port.in.AccountPreferencesUseCase;
import fr.vlegall.seal.identity.application.port.in.AccountPrivacyUseCase;
import fr.vlegall.seal.identity.infrastructure.web.dto.PreferencesBody;
import fr.vlegall.seal.identity.infrastructure.web.dto.PrivacyBody;
import fr.vlegall.seal.security.web.CurrentUser;
import jakarta.validation.Valid;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * Préférences (ACC-05) et confidentialité (ACC-06) du compte, section 14.2 du CDC et ADR 0056 (décision 3) : {@code GET}
 * rend l'objet complet, défauts compris ; {@code PUT} le remplace en entier. Session complète seulement
 * ({@code SecurityConfig}) ; les handlers vérifient à nouveau l'état du compte (SEC-03).
 */
@RestController
@RequestMapping("/api/v1/account")
public class AccountPreferencesController {

    private final AccountPreferencesUseCase preferences;
    private final AccountPrivacyUseCase privacy;

    public AccountPreferencesController(AccountPreferencesUseCase preferences, AccountPrivacyUseCase privacy) {
        this.preferences = preferences;
        this.privacy = privacy;
    }

    @GetMapping("/preferences")
    public PreferencesBody preferences(@CurrentUser UserId user) {
        return PreferencesBody.of(preferences.preferences(user));
    }

    @PutMapping("/preferences")
    public PreferencesBody replacePreferences(@CurrentUser UserId user, @Valid @RequestBody PreferencesBody body) {
        return PreferencesBody.of(preferences.replace(user, body.toPreferences()));
    }

    @GetMapping("/privacy")
    public PrivacyBody privacy(@CurrentUser UserId user) {
        return PrivacyBody.of(privacy.privacy(user));
    }

    @PutMapping("/privacy")
    public PrivacyBody replacePrivacy(@CurrentUser UserId user, @Valid @RequestBody PrivacyBody body) {
        return PrivacyBody.of(privacy.replace(user, body.toPrivacy()));
    }
}

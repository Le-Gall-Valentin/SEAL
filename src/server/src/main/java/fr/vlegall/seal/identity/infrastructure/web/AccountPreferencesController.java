package fr.vlegall.seal.identity.infrastructure.web;

import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.identity.application.port.in.AccountPreferencesUseCase;
import fr.vlegall.seal.identity.infrastructure.web.dto.PreferencesBody;
import fr.vlegall.seal.security.web.CurrentUser;
import jakarta.validation.Valid;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * Préférences du compte (ACC-05), section 14.2 du CDC et ADR 0056 (décision 3) : {@code GET} rend l'objet complet,
 * défauts compris ; {@code PUT} le remplace en entier. Session complète seulement ({@code SecurityConfig}) ; le handler
 * vérifie à nouveau l'état du compte (SEC-03).
 */
@RestController
@RequestMapping("/api/v1/account/preferences")
public class AccountPreferencesController {

    private final AccountPreferencesUseCase preferences;

    public AccountPreferencesController(AccountPreferencesUseCase preferences) {
        this.preferences = preferences;
    }

    @GetMapping
    public PreferencesBody preferences(@CurrentUser UserId user) {
        return PreferencesBody.of(preferences.preferences(user));
    }

    @PutMapping
    public PreferencesBody replace(@CurrentUser UserId user, @Valid @RequestBody PreferencesBody body) {
        return PreferencesBody.of(preferences.change(user, body.toPreferences()));
    }
}

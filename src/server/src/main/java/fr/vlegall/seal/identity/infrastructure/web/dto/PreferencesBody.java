package fr.vlegall.seal.identity.infrastructure.web.dto;

import fr.vlegall.seal.identity.domain.model.Preferences;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;

/**
 * Corps et réponse de {@code /api/v1/account/preferences} (ACC-05, ADR 0056, décision 3) : un objet fermé, chaque champ
 * obligatoire ; un champ inconnu est refusé par Jackson (section 14). Les listes de valeurs sont celles du domaine
 * ({@link Preferences}) : {@link #toPreferences()} refuse une valeur hors liste.
 */
public record PreferencesBody(
        @NotNull String theme,
        @NotNull String language,
        @NotNull String textSize,
        @NotNull String density,
        @NotNull String sendWith,
        @NotNull String timeFormat,
        @NotNull @Valid NotificationsBody notifications,
        @NotNull Integer lockAfterMinutes) {

    /** Notifications du bureau, son, aperçu du contenu. */
    public record NotificationsBody(
            @NotNull Boolean desktop,
            @NotNull Boolean sound,
            @NotNull Boolean preview) {}

    public static PreferencesBody of(Preferences p) {
        return new PreferencesBody(
                p.theme(),
                p.language(),
                p.textSize(),
                p.density(),
                p.sendWith(),
                p.timeFormat(),
                new NotificationsBody(
                        p.notifications().desktop(),
                        p.notifications().sound(),
                        p.notifications().preview()),
                p.lockAfterMinutes());
    }

    /** Appelé après la validation : 400 {@code VALIDATION_FAILED} pour une valeur hors liste. */
    public Preferences toPreferences() {
        return new Preferences(
                theme,
                language,
                textSize,
                density,
                sendWith,
                timeFormat,
                new Preferences.Notifications(notifications.desktop(), notifications.sound(), notifications.preview()),
                lockAfterMinutes);
    }
}

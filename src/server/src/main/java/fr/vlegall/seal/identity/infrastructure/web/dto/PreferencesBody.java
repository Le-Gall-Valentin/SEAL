package fr.vlegall.seal.identity.infrastructure.web.dto;

import fr.vlegall.seal.identity.domain.model.Preferences;
import jakarta.validation.Valid;
import jakarta.validation.constraints.AssertTrue;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;

/**
 * Corps et réponse de {@code /api/v1/account/preferences} (ACC-05, ADR 0056, décision 3) : un objet fermé, chaque champ
 * obligatoire et pris dans sa liste ; un champ inconnu est refusé par Jackson (section 14).
 */
public record PreferencesBody(
        @NotNull @Pattern(regexp = "system|light|dark") String theme,
        @NotNull @Pattern(regexp = "fr|en") String language,
        @NotNull @Pattern(regexp = "small|normal|large") String textSize,
        @NotNull @Pattern(regexp = "comfortable|compact") String density,
        @NotNull @Pattern(regexp = "enter|ctrlEnter") String sendWith,
        @NotNull @Pattern(regexp = "h24|h12") String timeFormat,
        @NotNull @Valid NotificationsBody notifications,
        @NotNull Integer lockAfterMinutes) {

    /** Notifications du bureau, son, aperçu du contenu. */
    public record NotificationsBody(
            @NotNull Boolean desktop,
            @NotNull Boolean sound,
            @NotNull Boolean preview) {}

    /** 1, 5 ou 15 minutes, les seuls choix de Parametres-Tablette. */
    @AssertTrue
    boolean isLockAfterMinutesAllowed() {
        return lockAfterMinutes == null || Preferences.LOCK_DELAYS.contains(lockAfterMinutes);
    }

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

    /** Appelé après la validation : chaque valeur est alors dans sa liste. */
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

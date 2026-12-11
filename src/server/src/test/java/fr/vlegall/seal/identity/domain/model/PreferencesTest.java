package fr.vlegall.seal.identity.domain.model;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/** ACC-05, ADR 0056 (décision 3) : un objet fermé, aux valeurs listées, avec ses défauts. */
class PreferencesTest {

    @Test
    @DisplayName(
            "ACC-05 : défauts de l'ADR 0056 : système, fr, normal, confortable, Entrée, 24 h, notifications, 15 min")
    void acc05Defaults() {
        assertThat(Preferences.DEFAULTS)
                .isEqualTo(new Preferences(
                        "system",
                        "fr",
                        "normal",
                        "comfortable",
                        "enter",
                        "h24",
                        new Preferences.Notifications(false, true, false),
                        15));
    }

    @Test
    @DisplayName("ACC-05 : chaque valeur hors liste est refusée")
    void acc05RejectsValuesOutsideTheLists() {
        Preferences.Notifications n = new Preferences.Notifications(false, true, false);
        assertThatThrownBy(() -> new Preferences("rose", "fr", "normal", "comfortable", "enter", "h24", n, 15))
                .isInstanceOf(IdentityException.SettingOutOfRange.class);
        assertThatThrownBy(() -> new Preferences("dark", "de", "normal", "comfortable", "enter", "h24", n, 15))
                .isInstanceOf(IdentityException.SettingOutOfRange.class);
        assertThatThrownBy(() -> new Preferences("dark", "en", "huge", "comfortable", "enter", "h24", n, 15))
                .isInstanceOf(IdentityException.SettingOutOfRange.class);
        assertThatThrownBy(() -> new Preferences("dark", "en", "large", "airy", "enter", "h24", n, 15))
                .isInstanceOf(IdentityException.SettingOutOfRange.class);
        assertThatThrownBy(() -> new Preferences("dark", "en", "large", "compact", "shiftEnter", "h24", n, 15))
                .isInstanceOf(IdentityException.SettingOutOfRange.class);
        assertThatThrownBy(() -> new Preferences("dark", "en", "large", "compact", "ctrlEnter", "h36", n, 15))
                .isInstanceOf(IdentityException.SettingOutOfRange.class);
        assertThatThrownBy(() -> new Preferences("dark", "en", "large", "compact", "ctrlEnter", "h12", n, 10))
                .isInstanceOf(IdentityException.SettingOutOfRange.class);
        assertThatThrownBy(() -> new Preferences("dark", "en", "large", "compact", "ctrlEnter", "h12", null, 1))
                .isInstanceOf(IdentityException.SettingOutOfRange.class);
        assertThat(new Preferences("dark", "en", "large", "compact", "ctrlEnter", "h12", n, 1).lockAfterMinutes())
                .isEqualTo(1);
    }
}

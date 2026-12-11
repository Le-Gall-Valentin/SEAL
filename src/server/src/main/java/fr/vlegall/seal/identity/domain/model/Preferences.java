package fr.vlegall.seal.identity.domain.model;

import java.util.Set;

/**
 * ACC-05, ADR 0056 (décision 3) : préférences du compte, un objet fermé aux valeurs listées. Ces listes sont la seule
 * source des valeurs admises : une valeur hors liste ne se construit pas ({@link IdentityException.SettingOutOfRange},
 * 400 {@code VALIDATION_FAILED}).
 *
 * @param lockAfterMinutes verrouillage du client après 1, 5 ou 15 minutes d'inactivité ; la maquette n'offre pas
 *     « jamais »
 */
public record Preferences(
        String theme,
        String language,
        String textSize,
        String density,
        String sendWith,
        String timeFormat,
        Notifications notifications,
        int lockAfterMinutes) {

    public static final Set<String> THEMES = Set.of("system", "light", "dark");
    public static final Set<String> LANGUAGES = Set.of("fr", "en");
    public static final Set<String> TEXT_SIZES = Set.of("small", "normal", "large");
    public static final Set<String> DENSITIES = Set.of("comfortable", "compact");
    public static final Set<String> SEND_KEYS = Set.of("enter", "ctrlEnter");
    public static final Set<String> TIME_FORMATS = Set.of("h24", "h12");
    public static final Set<Integer> LOCK_DELAYS = Set.of(1, 5, 15);

    /** Notifications du bureau, son, aperçu du contenu (masqué par défaut : aucun texte déchiffré sans accord). */
    public record Notifications(boolean desktop, boolean sound, boolean preview) {}

    /** ADR 0056 (décision 3) : valeurs d'un compte qui n'a encore rien réglé. */
    public static final Preferences DEFAULTS = new Preferences(
            "system", "fr", "normal", "comfortable", "enter", "h24", new Notifications(false, true, false), 15);

    public Preferences {
        require(THEMES, theme);
        require(LANGUAGES, language);
        require(TEXT_SIZES, textSize);
        require(DENSITIES, density);
        require(SEND_KEYS, sendWith);
        require(TIME_FORMATS, timeFormat);
        if (notifications == null || !LOCK_DELAYS.contains(lockAfterMinutes)) {
            throw new IdentityException.SettingOutOfRange();
        }
    }

    private static void require(Set<String> allowed, String value) {
        if (value == null || !allowed.contains(value)) {
            throw new IdentityException.SettingOutOfRange();
        }
    }
}

package fr.vlegall.seal.security.session;

import java.io.Serial;
import java.io.Serializable;
import org.jspecify.annotations.Nullable;

/**
 * AUTH-54, ADR 0055 (décision 13) : navigateur et système d'une session, tirés du User-Agent par une fonction pure, sans
 * dépendance. « Windows » n'a pas de version : le User-Agent ne la donne plus. {@code null} quand rien n'est reconnu ;
 * le client affiche alors son propre texte.
 */
public record UserAgentSummary(
        @Nullable String browser, @Nullable String os) implements Serializable {

    @Serial
    private static final long serialVersionUID = 1L;

    /** SEC-01 : seule la tête du User-Agent est lue. */
    private static final int MAX_LENGTH = 512;

    public static UserAgentSummary of(@Nullable String userAgent) {
        if (userAgent == null) {
            return new UserAgentSummary(null, null);
        }
        String ua = userAgent.length() > MAX_LENGTH ? userAgent.substring(0, MAX_LENGTH) : userAgent;
        return new UserAgentSummary(browser(ua), os(ua));
    }

    /** L'ordre compte : Edge, Opera et Samsung Internet se disent aussi Chrome, et Chrome se dit aussi Safari. */
    private static @Nullable String browser(String ua) {
        if (ua.contains("Edg/") || ua.contains("EdgA/") || ua.contains("EdgiOS/")) {
            return "Edge";
        }
        if (ua.contains("OPR/") || ua.contains("Opera")) {
            return "Opera";
        }
        if (ua.contains("SamsungBrowser/")) {
            return "Samsung Internet";
        }
        if (ua.contains("Firefox/") || ua.contains("FxiOS/")) {
            return "Firefox";
        }
        if (ua.contains("Chrome/") || ua.contains("CriOS/") || ua.contains("Chromium/")) {
            return "Chrome";
        }
        if (ua.contains("Safari/") && ua.contains("Version/")) {
            return "Safari";
        }
        return null;
    }

    /** iOS avant macOS : un iPhone se dit « like Mac OS X » ; Android et ChromeOS avant Linux. */
    private static @Nullable String os(String ua) {
        if (ua.contains("iPhone") || ua.contains("iPad") || ua.contains("iPod")) {
            return "iOS";
        }
        if (ua.contains("Android")) {
            return "Android";
        }
        if (ua.contains("CrOS")) {
            return "ChromeOS";
        }
        if (ua.contains("Windows")) {
            return "Windows";
        }
        if (ua.contains("Mac OS X") || ua.contains("Macintosh")) {
            return "macOS";
        }
        if (ua.contains("Linux") || ua.contains("X11")) {
            return "Linux";
        }
        return null;
    }
}

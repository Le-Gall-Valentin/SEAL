package fr.vlegall.seal.security.web;

import jakarta.servlet.http.HttpServletRequest;
import org.jspecify.annotations.Nullable;
import org.springframework.security.web.firewall.RequestRejectedException;

/**
 * Seule lecture de l'en-tête {@code User-Agent}, pour le journal (SEC-20) et les sessions (AUTH-54). Le pare-feu de
 * Spring Security ne vérifie un en-tête qu'au moment où on le lit : un caractère de contrôle (U+0085…) lèverait alors
 * une exception au milieu de la connexion, après la vérification du mot de passe, et la tentative manquerait au journal
 * (ACC-08, ADR 0058 décision 10). Un agent refusé est traité comme absent.
 */
public final class UserAgentHeader {

    private UserAgentHeader() {}

    public static @Nullable String of(HttpServletRequest request) {
        try {
            return request.getHeader("User-Agent");
        } catch (RequestRejectedException rejected) {
            return null;
        }
    }
}

package fr.vlegall.seal.security.web;

import jakarta.servlet.http.HttpServletRequest;
import java.util.Set;
import org.springframework.http.HttpMethod;

/**
 * TRN-02, ADR 0061 (décision 5) : une adresse de page, que le serveur sert par le client compilé, qui redirige une route
 * inconnue vers l'accueil. N'est jamais une page : l'API, les fichiers compilés, l'administration, la connexion OAuth
 * de Spring, la WebSocket, l'erreur, la spécification OpenAPI (API-03), ni une adresse dont un segment désigne un fichier (un point) ou est vide.
 */
public final class ClientPages {

    /** Les premiers segments qui ne sont jamais des pages. */
    private static final Set<String> RESERVED =
            Set.of("api", "assets", "actuator", "login", "oauth2", "ws", "error", "v3", "swagger-ui");

    /** Au-delà, l'adresse n'est pas celle d'un écran (SEC-01). */
    private static final int MAX_LENGTH = 512;

    /**
     * Motif du contrôleur : son premier segment n'est ni réservé ni un fichier, pour laisser les fichiers compilés
     * ({@code /assets/**}, {@code /favicon.svg}) au gestionnaire des ressources ; {@link #isPage} juge le reste.
     */
    static final String PATTERN = "/{page:(?!(?:api|assets|actuator|login|oauth2|ws|error|v3|swagger-ui)$)[^.]+}/**";

    private ClientPages() {}

    /** Vrai pour un GET d'une adresse de page. */
    public static boolean matches(HttpServletRequest request) {
        return HttpMethod.GET.matches(request.getMethod())
                && isPage(request.getRequestURI()
                        .substring(request.getContextPath().length()));
    }

    /** Vrai si {@code path}, sans requête ni contexte, est l'adresse d'une page. */
    static boolean isPage(String path) {
        if (path.length() < 2 || path.length() > MAX_LENGTH || path.charAt(0) != '/') {
            return false;
        }
        String[] segments = path.substring(1).split("/", -1);
        if (RESERVED.contains(segments[0])) {
            return false;
        }
        for (int index = 0; index < segments.length; index++) {
            String segment = segments[index];
            boolean last = index == segments.length - 1;
            // Un segment vide n'est admis qu'en fin d'adresse (« /amis/ »).
            if ((segment.isEmpty() && !last) || segment.contains(".") || segment.contains("%")) {
                return false;
            }
        }
        return true;
    }
}

package fr.vlegall.seal.security.web;

import jakarta.servlet.http.HttpServletRequest;
import java.nio.charset.StandardCharsets;
import java.util.Set;
import org.springframework.http.HttpMethod;
import org.springframework.web.util.UriUtils;

/**
 * TRN-02, ADR 0061 (décision 5) : une adresse de page, que le serveur sert par le client compilé, qui redirige une route
 * inconnue vers l'accueil. Chaque segment est jugé décodé. N'est jamais une page : un premier segment réservé (l'API,
 * les fichiers compilés, l'administration, la connexion OAuth de Spring, la WebSocket, l'erreur, la spécification
 * OpenAPI d'API-03), un point dans le premier ou le dernier segment (un fichier), un segment vide ailleurs qu'en fin, un
 * segment mal encodé, « . » ou « .. », ou qui décode un séparateur, un « % » ou un caractère de contrôle.
 */
public final class ClientPages {

    /** Les premiers segments qui ne sont jamais des pages, en une seule liste pour l'ensemble et pour le motif. */
    private static final String RESERVED_ALTERNATION = "api|assets|actuator|login|oauth2|ws|error|v3|swagger-ui";

    private static final Set<String> RESERVED = Set.of(RESERVED_ALTERNATION.split("\\|"));

    /** Au-delà, l'adresse n'est pas celle d'un écran (SEC-01). */
    private static final int MAX_LENGTH = 512;

    /**
     * Motif du contrôleur : son premier segment n'est ni réservé ni un fichier, pour laisser les fichiers compilés
     * ({@code /assets/**}, {@code /favicon.svg}) au gestionnaire des ressources ; {@link #isPage} juge le reste.
     */
    static final String PATTERN = "/{page:(?!(?:" + RESERVED_ALTERNATION + ")$)[^.]+}/**";

    private ClientPages() {}

    /** Vrai pour un GET d'une adresse de page. */
    public static boolean matches(HttpServletRequest request) {
        return HttpMethod.GET.matches(request.getMethod())
                && isPage(request.getRequestURI()
                        .substring(request.getContextPath().length()));
    }

    /** Vrai si {@code path}, encodé, sans requête ni contexte, est l'adresse d'une page. */
    static boolean isPage(String path) {
        if (path.length() < 2 || path.length() > MAX_LENGTH || path.charAt(0) != '/') {
            return false;
        }
        String[] segments = path.substring(1).split("/", -1);
        for (int index = 0; index < segments.length; index++) {
            String segment = decoded(segments[index]);
            boolean first = index == 0;
            boolean last = index == segments.length - 1;
            if (segment == null
                    || (first && RESERVED.contains(segment))
                    // Un segment vide n'est admis qu'en fin d'adresse (« /amis/ »).
                    || (segment.isEmpty() && !last)
                    || ((first || last) && segment.indexOf('.') >= 0)
                    || segment.equals(".")
                    || segment.equals("..")) {
                return false;
            }
        }
        return true;
    }

    /** Le segment décodé, ou {@code null} s'il est mal encodé ou s'il décode un séparateur, un « % » ou un contrôle. */
    private static String decoded(String raw) {
        String segment;
        try {
            segment = UriUtils.decode(raw, StandardCharsets.UTF_8);
        } catch (IllegalArgumentException malformed) {
            return null;
        }
        for (int index = 0; index < segment.length(); index++) {
            char character = segment.charAt(index);
            if (character == '/'
                    || character == '\\'
                    || character == '%'
                    || character == ';'
                    || character == '�'
                    || Character.isISOControl(character)) {
                return null;
            }
        }
        return segment;
    }
}

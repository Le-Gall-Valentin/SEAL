package fr.vlegall.seal.security.web;

import jakarta.servlet.http.HttpServletRequest;
import java.util.List;
import org.springframework.http.HttpMethod;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.servlet.resource.NoResourceFoundException;

/**
 * TRN-02, ADR 0024 (point 5) : les adresses des écrans du client, ouvertes directement ou rechargées, renvoient le
 * client compilé, sur l'origine unique, par GET seulement. Les écrans nommés sont publics par la sécurité ; toute autre
 * adresse de page l'est aussi, par le motif de {@link ClientPages} et {@link ClientPageMatcher} (ADR 0061, décision 5).
 */
@Controller
public class ClientRoutesController {

    public static final String LOGIN = "/connexion";

    private static final String REGISTER = "/inscription";
    public static final String VERIFY_EMAIL = "/verification-courriel";
    private static final String FORGOT_PASSWORD = "/mot-de-passe/oublie";
    // AUTH-70, ADR 0022 : adresse du lien envoyé par courriel.
    private static final String RESET_PASSWORD = "/mot-de-passe/nouveau";
    /** AUTH-32, ADR 0032 (point 4) : choix de l'identifiant après un premier passage OAuth (Identifiant-OAuth). */
    public static final String CHOOSE_USERNAME = "/inscription/identifiant";

    /** ADR 0034 (point 2) : écran Paramètres, où revient une ré-authentification OAuth (AUTH-55). */
    public static final String SETTINGS = "/parametres";
    /** AUTH-24, ADR 0055 (décision 3) : Verification-2FA, pour la session qui attend le code TOTP. */
    private static final String TWO_FACTOR = "/double-authentification";
    /** FRD-10, ADR 0038 (point 5) : écran Amis ; l'onglet Invitations est un paramètre de requête. */
    private static final String FRIENDS = "/amis";
    /** ADR 0032 (point 2) : retours vers l'écran de connexion, avec un code de la section 14.6 du CDC. */
    public static final String LOGIN_REQUEST_REJECTED = LOGIN + "?erreur=REQUEST_REJECTED";

    public static final String LOGIN_RATE_LIMITED = LOGIN + "?erreur=RATE_LIMITED";

    public static final String LOGIN_OAUTH_EMAIL_IN_USE = LOGIN + "?erreur=OAUTH_EMAIL_IN_USE";
    /** ADR 0034 (point 2) : retours d'une ré-authentification refusée vers les paramètres, avec les mêmes codes. */
    public static final String SETTINGS_REQUEST_REJECTED = SETTINGS + "?erreur=REQUEST_REJECTED";

    public static final String SETTINGS_RATE_LIMITED = SETTINGS + "?erreur=RATE_LIMITED";

    /** ACC-04, ADR 0055 : le retour d'une liaison dont l'identité appartient déjà à un compte. */
    public static final String SETTINGS_OAUTH_ALREADY_LINKED = SETTINGS + "?erreur=OAUTH_ALREADY_LINKED";

    /** Adresses ouvertes à tous par {@code SecurityConfig}, comme {@code /} : du HTML statique, sans donnée. */
    public static final List<String> PATHS = List.of(
            LOGIN,
            REGISTER,
            VERIFY_EMAIL,
            FORGOT_PASSWORD,
            RESET_PASSWORD,
            CHOOSE_USERNAME,
            SETTINGS,
            FRIENDS,
            TWO_FACTOR);

    /**
     * ADR 0032 (point 2) et ADR 0034 (point 2) : adresse d'un départ ou d'un retour OAuth refusé, aux paramètres pour
     * une ré-authentification, à la connexion sinon. Toujours une constante (A01, redirection ouverte).
     */
    public static String rejectedTo(boolean reauthentication) {
        return reauthentication ? SETTINGS_REQUEST_REJECTED : LOGIN_REQUEST_REJECTED;
    }

    /** Même choix pour un départ ou un retour OAuth au-delà de sa limite (SEC-10). */
    public static String rateLimitedTo(boolean reauthentication) {
        return reauthentication ? SETTINGS_RATE_LIMITED : LOGIN_RATE_LIMITED;
    }

    @GetMapping({
        LOGIN,
        REGISTER,
        VERIFY_EMAIL,
        FORGOT_PASSWORD,
        RESET_PASSWORD,
        CHOOSE_USERNAME,
        SETTINGS,
        FRIENDS,
        TWO_FACTOR
    })
    String client() {
        return "forward:/index.html";
    }

    /**
     * ADR 0061 (décision 5) : toute autre adresse de page rend le même client, qui redirige une route inconnue vers
     * l'accueil. Le motif laisse passer un fichier hors du premier segment ({@code /amis/x.js}), que la sécurité refuse
     * déjà ; s'il arrivait ici, {@link ClientPages} le rendrait introuvable, jamais le client (défense en profondeur).
     */
    @GetMapping(ClientPages.PATTERN)
    String otherPage(HttpServletRequest request) throws NoResourceFoundException {
        if (!ClientPages.matches(request)) {
            String path = request.getRequestURI();
            throw new NoResourceFoundException(HttpMethod.GET, path, path);
        }
        return "forward:/index.html";
    }
}

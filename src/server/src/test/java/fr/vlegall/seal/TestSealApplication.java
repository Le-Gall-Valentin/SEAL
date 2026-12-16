package fr.vlegall.seal;

import fr.vlegall.seal.common.DataKey;
import fr.vlegall.seal.common.PasswordPepper;
import java.security.SecureRandom;
import java.util.Arrays;
import java.util.Base64;
import org.springframework.boot.SpringApplication;

/**
 * Lance SEAL en développement avec un PostgreSQL jetable : {@code ./mvnw spring-boot:test-run}, depuis {@code src/server}.
 * Sans {@code SEAL_PASSWORD_PEPPER} ni {@code SEAL_DATA_KEY}, un poivre et une clé aléatoires servent le temps du
 * lancement (ADR 0026, point 8 ; ADR 0055). Le profil demo s'applique, donc TLS : les certificats de {@code src/certs}
 * doivent exister ({@code scripts/gen-certs.sh}).
 */
public class TestSealApplication {

    /** ADR 0026, point 8 : variable lue par {@code seal.passwords.pepper}. */
    static final String PEPPER_VARIABLE = "SEAL_PASSWORD_PEPPER";

    static final String PEPPER_PROPERTY = "seal.passwords.pepper";

    /** AUTH-41, ADR 0055 : variable lue par {@code seal.data-protection.key}. */
    static final String DATA_KEY_VARIABLE = "SEAL_DATA_KEY";

    static final String DATA_KEY_PROPERTY = "seal.data-protection.key";

    public static void main(String[] args) {
        // La base Testcontainers est jetable : un secret jetable ne perd rien. Docker et la production restent en échec
        // fermé ; les valeurs ne sont jamais affichées (SEC-21).
        if (!given(PEPPER_VARIABLE, PEPPER_PROPERTY, args)) {
            System.setProperty(PEPPER_VARIABLE, randomSecret(PasswordPepper.BYTES));
            System.err.println("SEAL en développement : poivre des mots de passe aléatoire, propre à ce lancement"
                    + " (ADR 0026, point 8)");
        }
        if (!given(DATA_KEY_VARIABLE, DATA_KEY_PROPERTY, args)) {
            System.setProperty(DATA_KEY_VARIABLE, randomSecret(DataKey.BYTES));
            System.err.println("SEAL en développement : clé serveur SEAL_DATA_KEY aléatoire, propre à ce lancement ;"
                    + " les TOTP activés ne survivent pas au redémarrage (ADR 0055)");
        }
        // API-03, ADR 0057 (décision 5) : en développement, la spécification OpenAPI est servie (/v3/api-docs).
        System.setProperty("springdoc.api-docs.enabled", "true");
        SpringApplication.from(SealApplication::main)
                .with(TestcontainersConfiguration.class)
                .run(args);
    }

    /** Vrai si le secret est déjà donné : par l'environnement, une propriété système ou la ligne de commande. */
    static boolean given(String variable, String property, String[] args) {
        String fromEnvironment = System.getenv(variable);
        return (fromEnvironment != null && !fromEnvironment.isBlank())
                || System.getProperty(variable) != null
                || Arrays.stream(args).anyMatch(arg -> arg.startsWith("--" + property + "="));
    }

    /** {@code bytes} octets aléatoires en base64 (ADR 0026, point 8). */
    static String randomSecret(int bytes) {
        byte[] secret = new byte[bytes];
        new SecureRandom().nextBytes(secret);
        return Base64.getEncoder().encodeToString(secret);
    }
}

package fr.vlegall.seal.common;

import java.util.Base64;

/**
 * Secret serveur de 32 octets en base64, lu dans une variable d'environnement (ADR 0026, ADR 0055). Absent, illisible
 * ou d'une autre taille, il arrête le démarrage avec un message qui nomme la variable, jamais la valeur reçue (SEC-21).
 */
final class ServerSecret {

    static final int BYTES = 32;

    private ServerSecret() {}

    /**
     * @param variable variable d'environnement, nommée dans le message
     * @param property propriété Spring qui la lit
     * @param adr décision qui fixe le secret
     */
    static byte[] decode(String value, String variable, String property, String adr) {
        if (value == null || value.isBlank()) {
            throw new IllegalArgumentException(
                    variable + " est vide : lancez scripts/gen-certs.sh (" + property + ", " + adr + ")");
        }
        byte[] decoded;
        try {
            decoded = Base64.getDecoder().decode(value);
        } catch (IllegalArgumentException e) {
            // Sans cause chaînée : le message de java.util.Base64 cite le caractère fautif, un morceau du secret
            // (SEC-21).
            throw invalid(variable, property);
        }
        if (decoded.length != BYTES) {
            throw invalid(variable, property);
        }
        return decoded;
    }

    /** Message fixe, sans la valeur reçue (SEC-21). */
    private static IllegalArgumentException invalid(String variable, String property) {
        return new IllegalArgumentException(
                variable + " (" + property + ") doit valoir " + BYTES + " octets en base64");
    }
}

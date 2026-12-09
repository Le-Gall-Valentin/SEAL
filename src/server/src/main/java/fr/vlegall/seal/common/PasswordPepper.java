package fr.vlegall.seal.common;

import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * AUTH-13, ADR 0026 : poivre des mots de passe, commun à tout le serveur. 32 octets en base64, lus dans
 * {@code SEAL_PASSWORD_PEPPER} ({@code seal.passwords.pepper}) et jamais écrits en base (SEC-22). Un poivre absent,
 * illisible ou d'une autre taille arrête le démarrage ; sa valeur n'apparaît dans aucun message ni {@code toString}
 * (SEC-21). Distinct de {@link SealProperties} : seul le hacheur des mots de passe le reçoit.
 */
@ConfigurationProperties("seal.passwords")
public final class PasswordPepper {

    /** ADR 0026 : 256 bits, la taille de la sortie de HMAC-SHA256. */
    public static final int BYTES = ServerSecret.BYTES;

    private final byte[] value;

    /** @param pepper 32 octets en base64 */
    public PasswordPepper(String pepper) {
        this.value = ServerSecret.decode(pepper, "SEAL_PASSWORD_PEPPER", "seal.passwords.pepper", "ADR 0026");
    }

    /** Une copie : l'appelant ne peut pas modifier le poivre. */
    public byte[] value() {
        return value.clone();
    }

    @Override
    public String toString() {
        return "PasswordPepper[***]";
    }
}

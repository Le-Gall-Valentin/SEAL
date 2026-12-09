package fr.vlegall.seal.common;

import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * AUTH-41, ADR 0055 : clé serveur du chiffrement au repos (secret TOTP), en AES-256-GCM. 32 octets en base64, lus dans
 * {@code SEAL_DATA_KEY} ({@code seal.data-protection.key}) et jamais écrits en base. Une clé absente, illisible ou d'une
 * autre taille arrête le démarrage ; sa valeur n'apparaît dans aucun message ni {@code toString} (SEC-21). Distincte de
 * {@link SealProperties} : seul le contexte {@code mfa} la reçoit.
 */
@ConfigurationProperties("seal.data-protection")
public final class DataKey {

    /** AES-256. */
    public static final int BYTES = ServerSecret.BYTES;

    private final byte[] value;

    /** @param key 32 octets en base64 */
    public DataKey(String key) {
        this.value = ServerSecret.decode(key, "SEAL_DATA_KEY", "seal.data-protection.key", "ADR 0055");
    }

    /** Une copie : l'appelant ne peut pas modifier la clé. */
    public byte[] value() {
        return value.clone();
    }

    @Override
    public String toString() {
        return "DataKey[***]";
    }
}

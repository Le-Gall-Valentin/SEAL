package fr.vlegall.seal.crypto;

import java.nio.ByteBuffer;
import java.security.GeneralSecurityException;
import java.util.Arrays;
import javax.crypto.Cipher;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;

/**
 * AUTH-41, ADR 0055 : chiffrement au repos par la clé serveur {@code SEAL_DATA_KEY}, en AES-256-GCM de la JCA. Le
 * résultat est {@code nonce (12 octets) ‖ texte chiffré ‖ étiquette (16 octets)} ; le nonce est tiré à chaque
 * chiffrement. L'AAD lie le contenu à son propriétaire : un secret recopié sur un autre compte ne s'ouvre pas.
 */
public final class DataKeyCipher {

    public static final int KEY_BYTES = 32;

    private static final int NONCE_BYTES = 12;

    private static final int TAG_BITS = 128;

    private final SecretKeySpec key;

    public DataKeyCipher(byte[] key) {
        if (key == null || key.length != KEY_BYTES) {
            throw new IllegalArgumentException("clé AES-256 de " + KEY_BYTES + " octets attendue");
        }
        this.key = new SecretKeySpec(Arrays.copyOf(key, KEY_BYTES), "AES");
    }

    public byte[] seal(byte[] plaintext, byte[] aad) {
        byte[] nonce = Randoms.bytes(NONCE_BYTES);
        try {
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.ENCRYPT_MODE, key, new GCMParameterSpec(TAG_BITS, nonce));
            cipher.updateAAD(aad);
            byte[] sealed = cipher.doFinal(plaintext);
            return ByteBuffer.allocate(NONCE_BYTES + sealed.length)
                    .put(nonce)
                    .put(sealed)
                    .array();
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException("AES-256-GCM indisponible dans la JCA", e);
        }
    }

    /** @throws IllegalArgumentException contenu trop court, modifié, ou scellé pour une autre AAD ou une autre clé */
    public byte[] open(byte[] sealed, byte[] aad) {
        if (sealed == null || sealed.length < NONCE_BYTES + TAG_BITS / 8) {
            throw invalid();
        }
        try {
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(
                    Cipher.DECRYPT_MODE,
                    key,
                    new GCMParameterSpec(TAG_BITS, Arrays.copyOfRange(sealed, 0, NONCE_BYTES)));
            cipher.updateAAD(aad);
            return cipher.doFinal(sealed, NONCE_BYTES, sealed.length - NONCE_BYTES);
        } catch (GeneralSecurityException e) {
            // Sans cause chaînée : rien du contenu ni de la clé ne sort (SEC-21).
            throw invalid();
        }
    }

    private static IllegalArgumentException invalid() {
        return new IllegalArgumentException("contenu chiffré illisible avec SEAL_DATA_KEY");
    }

    @Override
    public String toString() {
        return "DataKeyCipher[***]";
    }
}

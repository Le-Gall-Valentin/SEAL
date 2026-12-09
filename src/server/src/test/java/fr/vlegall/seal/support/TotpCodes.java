package fr.vlegall.seal.support;

import fr.vlegall.seal.crypto.Totp;
import java.time.Instant;
import java.util.Locale;

/** Application d'authentification des tests : relit le secret base32 montré par {@code setup} (AUTH-40). */
public final class TotpCodes {

    private static final String ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

    private TotpCodes() {}

    /** Code du pas qui contient {@code instant}, décalé de {@code offset} pas. */
    public static String at(String base32Secret, Instant instant, long offset) {
        return Totp.code(decode(base32Secret), Totp.stepAt(instant) + offset);
    }

    /** Base32 de la RFC 4648, sans remplissage. */
    public static byte[] decode(String base32) {
        String text = base32.toUpperCase(Locale.ROOT);
        byte[] out = new byte[text.length() * 5 / 8];
        int buffer = 0;
        int bits = 0;
        int index = 0;
        for (char c : text.toCharArray()) {
            int value = ALPHABET.indexOf(c);
            if (value < 0) {
                throw new IllegalArgumentException("caractère base32 invalide");
            }
            buffer = (buffer << 5) | value;
            bits += 5;
            if (bits >= 8) {
                out[index++] = (byte) (buffer >>> (bits - 8));
                bits -= 8;
            }
        }
        return out;
    }
}

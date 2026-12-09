package fr.vlegall.seal.crypto;

import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.time.Instant;
import java.util.OptionalLong;
import java.util.regex.Pattern;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;

/**
 * AUTH-40, ADR 0055 (décision 1) : TOTP de la RFC 6238 sur le HMAC-SHA1 de la JCA (troncature dynamique de la
 * RFC 4226, 5.3), pas de 30 secondes depuis l'époque Unix, 6 chiffres, tolérance d'un pas de part et d'autre.
 * Prouvé par les vecteurs de l'annexe B ({@code src/protocol/vectors/totp-rfc6238.json}, QA-01).
 */
public final class Totp {

    /** AUTH-40 : secret de 160 bits. */
    public static final int SECRET_BYTES = 20;

    public static final int PERIOD_SECONDS = 30;

    public static final int DIGITS = 6;

    private static final Pattern CODE = Pattern.compile("[0-9]{" + DIGITS + "}");

    private Totp() {}

    /** Un secret neuf, tiré par {@link Randoms}. */
    public static byte[] newSecret() {
        return Randoms.bytes(SECRET_BYTES);
    }

    /** Numéro du pas de temps qui contient {@code instant}. */
    public static long stepAt(Instant instant) {
        return Math.floorDiv(instant.getEpochSecond(), PERIOD_SECONDS);
    }

    /** Code à 6 chiffres du pas {@code step}. */
    public static String code(byte[] secret, long step) {
        return code(secret, step, DIGITS);
    }

    /** Code à {@code digits} chiffres : la RFC 6238 donne ses vecteurs en 8 chiffres. */
    static String code(byte[] secret, long step, int digits) {
        if (secret.length != SECRET_BYTES) {
            throw new IllegalArgumentException("secret TOTP de " + SECRET_BYTES + " octets attendu");
        }
        byte[] mac;
        try {
            Mac hmac = Mac.getInstance("HmacSHA1");
            hmac.init(new SecretKeySpec(secret, "HmacSHA1"));
            mac = hmac.doFinal(ByteBuffer.allocate(Long.BYTES).putLong(step).array());
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException("HMAC-SHA1 indisponible dans la JCA", e);
        }
        int offset = mac[mac.length - 1] & 0x0F;
        int binary = ((mac[offset] & 0x7F) << 24)
                | ((mac[offset + 1] & 0xFF) << 16)
                | ((mac[offset + 2] & 0xFF) << 8)
                | (mac[offset + 3] & 0xFF);
        int modulus = (int) Math.pow(10, digits);
        String code = Integer.toString(binary % modulus);
        return "0".repeat(digits - code.length()) + code;
    }

    /**
     * AUTH-40 : le pas, parmi le courant et ses deux voisins, dont {@code code} est le code ; vide sinon, ou si la
     * saisie n'a pas la forme d'un code. Les trois pas sont comparés en temps constant ; l'anti-rejeu (AUTH-42) revient
     * à l'appelant, qui compare le pas rendu au dernier accepté.
     */
    public static OptionalLong matchingStep(byte[] secret, String code, Instant now) {
        if (code == null || !CODE.matcher(code).matches()) {
            return OptionalLong.empty();
        }
        byte[] given = code.getBytes(StandardCharsets.US_ASCII);
        long current = stepAt(now);
        OptionalLong found = OptionalLong.empty();
        for (long step = current - 1; step <= current + 1; step++) {
            boolean equal = Digests.equal(code(secret, step).getBytes(StandardCharsets.US_ASCII), given);
            if (equal && found.isEmpty()) {
                found = OptionalLong.of(step);
            }
        }
        return found;
    }
}

package fr.vlegall.seal.crypto;

import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Optional;
import java.util.regex.Pattern;

/**
 * AUTH-43 : 10 codes de secours de 80 bits, 16 caractères base32 montrés sous la forme {@code XXXX-XXXX-XXXX-XXXX},
 * stockés hachés en SHA-256. La saisie est comparée sans tirets, espaces ni casse.
 */
public final class RecoveryCodes {

    public static final int COUNT = 10;

    private static final int CODE_BYTES = 10;

    private static final Pattern NORMALIZED = Pattern.compile("[A-Z2-7]{16}");

    private RecoveryCodes() {}

    public static List<String> generate() {
        List<String> codes = new ArrayList<>(COUNT);
        while (codes.size() < COUNT) {
            String raw = Base32.encode(Randoms.bytes(CODE_BYTES));
            String code = raw.substring(0, 4) + "-" + raw.substring(4, 8) + "-" + raw.substring(8, 12) + "-"
                    + raw.substring(12, 16);
            if (!codes.contains(code)) {
                codes.add(code);
            }
        }
        return List.copyOf(codes);
    }

    /** SHA-256 de la forme normalisée, ou vide si la saisie n'a pas la forme d'un code. */
    public static Optional<byte[]> hash(String input) {
        if (input == null) {
            return Optional.empty();
        }
        String normalized = input.replace("-", "").replace(" ", "").toUpperCase(Locale.ROOT);
        if (!NORMALIZED.matcher(normalized).matches()) {
            return Optional.empty();
        }
        return Optional.of(Digests.sha256(normalized.getBytes(StandardCharsets.US_ASCII)));
    }
}

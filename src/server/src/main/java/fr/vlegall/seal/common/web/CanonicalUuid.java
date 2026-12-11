package fr.vlegall.seal.common.web;

import java.util.Objects;
import java.util.Optional;
import java.util.UUID;
import java.util.regex.Pattern;

/**
 * ADR 0006 : un identifiant de l'API ou du protocole n'a qu'une forme, 8-4-4-4-12 en minuscules. {@link
 * UUID#fromString} accepterait aussi {@code 1-2-3-4-5} et les majuscules.
 */
public final class CanonicalUuid {

    private static final Pattern LOWERCASE =
            Pattern.compile("[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}");

    private CanonicalUuid() {}

    /** Vide si {@code value} n'est pas sous la forme canonique. */
    public static Optional<UUID> parse(String value) {
        Objects.requireNonNull(value, "value");
        return LOWERCASE.matcher(value).matches() ? Optional.of(UUID.fromString(value)) : Optional.empty();
    }
}

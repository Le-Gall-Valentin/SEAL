package fr.vlegall.seal.authentication.domain.model;

import java.time.Instant;
import java.util.Objects;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * ACC-08, ADR 0058 (décision 3) : un événement du journal de sécurité, tel que son titulaire le voit. Jamais les
 * détails bruts du journal : une seule valeur, tirée d'une liste blanche par type.
 *
 * @param type type de l'événement (SEC-20), pris dans la liste blanche
 * @param ipPrefix adresse tronquée (IPv4 /24, IPv6 /48), ou {@code null}
 * @param browser navigateur tiré du User-Agent (ADR 0055), ou {@code null}
 * @param os système tiré du User-Agent, ou {@code null}
 * @param detail fournisseur, méthode de connexion ou nombre de sessions, ou {@code null}
 */
public record SecurityEventEntry(
        UUID id,
        String type,
        Instant occurredAt,
        @Nullable String ipPrefix,
        @Nullable String browser,
        @Nullable String os,
        @Nullable String detail) {

    public SecurityEventEntry {
        Objects.requireNonNull(id, "id");
        Objects.requireNonNull(type, "type");
        Objects.requireNonNull(occurredAt, "occurredAt");
    }
}

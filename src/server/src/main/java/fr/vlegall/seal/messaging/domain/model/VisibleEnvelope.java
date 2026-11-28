package fr.vlegall.seal.messaging.domain.model;

import java.time.Duration;
import java.time.Instant;
import java.util.HashSet;
import java.util.List;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

/**
 * CDC 7.3 : enveloppe d'un message, seule partie visible du serveur. Le constructeur applique les règles de MSG-21 et
 * le format de MSG-25 (UUIDv7) ; {@link #requireFresh} applique sa fenêtre de 5 minutes. {@code json} est l'enveloppe
 * relue et réécrite par Jackson, que la base normalise ensuite ({@code jsonb}) ; l'empreinte se calcule sur les champs,
 * jamais sur ce texte (ADR 0046).
 */
public record VisibleEnvelope(
        UUID messageId,
        UUID conversationId,
        UUID senderId,
        byte[] senderCertSerial,
        byte[] nonce,
        byte[] ciphertext,
        List<Wrap> wraps,
        String json) {

    public static final int VERSION = 1;
    public static final String SUITE = "SEAL1-X25519-A256GCM-ED25519";
    public static final int SERIAL_BYTES = 16;
    public static final int NONCE_BYTES = 12;
    /** L'étiquette GCM de 16 octets : un chiffré plus court ne peut pas venir d'un client. */
    public static final int MIN_CIPHERTEXT_BYTES = 16;
    /** MSG-21 : chiffré de 24 Kio au plus. */
    public static final int MAX_CIPHERTEXT_BYTES = 24 * 1024;
    /** MSG-21 : 50 encapsulations au plus, une par membre. */
    public static final int MAX_WRAPS = 50;
    /** MSG-25 : écart admis entre la date du messageId et l'horloge du serveur. */
    public static final Duration CLOCK_TOLERANCE = Duration.ofMinutes(5);

    private static final int UUID_V7 = 7;
    private static final int RFC_9562_VARIANT = 2;

    public VisibleEnvelope {
        Objects.requireNonNull(messageId, "messageId");
        Objects.requireNonNull(conversationId, "conversationId");
        Objects.requireNonNull(senderId, "senderId");
        Objects.requireNonNull(json, "json");
        if (messageId.version() != UUID_V7 || messageId.variant() != RFC_9562_VARIANT) {
            throw new MessageException.Invalid();
        }
        senderCertSerial = sized(senderCertSerial, SERIAL_BYTES, SERIAL_BYTES);
        nonce = sized(nonce, NONCE_BYTES, NONCE_BYTES);
        ciphertext = sized(ciphertext, MIN_CIPHERTEXT_BYTES, MAX_CIPHERTEXT_BYTES);
        wraps = List.copyOf(Objects.requireNonNull(wraps, "wraps"));
        Set<UUID> recipients = new HashSet<>();
        if (wraps.isEmpty()
                || wraps.size() > MAX_WRAPS
                || !wraps.stream().allMatch(wrap -> recipients.add(wrap.recipientId()))) {
            throw new MessageException.Invalid();
        }
    }

    private static byte[] sized(byte[] value, int min, int max) {
        if (value == null || value.length < min || value.length > max) {
            throw new MessageException.Invalid();
        }
        return value.clone();
    }

    /** MSG-25 : la date du messageId est à moins de 5 minutes de l'horloge du serveur, avant comme après. */
    public void requireFresh(Instant now) {
        Instant minted = mintedAt();
        if (!minted.isAfter(now.minus(CLOCK_TOLERANCE)) || !minted.isBefore(now.plus(CLOCK_TOLERANCE))) {
            throw new MessageException.Invalid();
        }
    }

    /** Date d'un UUIDv7 : ses 48 premiers bits, en millisecondes Unix (RFC 9562). */
    public Instant mintedAt() {
        return Instant.ofEpochMilli(messageId.getMostSignificantBits() >>> 16);
    }

    /** Les destinataires des encapsulations, distincts, sans ordre. */
    public Set<UUID> recipientIds() {
        return wraps.stream().map(Wrap::recipientId).collect(Collectors.toUnmodifiableSet());
    }

    /** SEC-21 : les identifiants seuls ; ni octets ni JSON de l'enveloppe dans un journal. */
    @Override
    public String toString() {
        return "VisibleEnvelope[messageId=" + messageId + ", conversationId=" + conversationId + ", senderId="
                + senderId + ", wraps=" + wraps.size() + "]";
    }

    @Override
    public byte[] senderCertSerial() {
        return senderCertSerial.clone();
    }

    @Override
    public byte[] nonce() {
        return nonce.clone();
    }

    @Override
    public byte[] ciphertext() {
        return ciphertext.clone();
    }
}

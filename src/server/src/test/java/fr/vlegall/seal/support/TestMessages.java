package fr.vlegall.seal.support;

import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.common.web.Base64Url;
import fr.vlegall.seal.keys.domain.model.SubkeyBinding;
import fr.vlegall.seal.keys.domain.model.SubkeyKem;
import fr.vlegall.seal.pki.domain.model.SealCertificate;
import java.security.SecureRandom;
import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Map;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ArrayNode;
import tools.jackson.databind.node.ObjectNode;

/**
 * Messages de test : certificat et sous-clé écrits en base, et enveloppe visible aux bonnes tailles (CDC 7.3). Le
 * serveur ne voit ni la signature ni le chiffré : des octets au hasard suffisent pour éprouver ses contrôles.
 */
public final class TestMessages {

    private static final SecureRandom RANDOM = new SecureRandom();
    private static final JsonMapper JSON = JsonMapper.builder().build();

    private TestMessages() {}

    private static byte[] random(int length) {
        byte[] bytes = new byte[length];
        RANDOM.nextBytes(bytes);
        return bytes;
    }

    /** Certificat non révoqué de {@code user}, émis il y a une heure, bien encodé (la signature est au hasard). */
    public static byte[] certify(JdbcClient jdbc, UUID user) {
        return certify(jdbc, user, random(SealCertificate.PUBLIC_KEY_BYTES));
    }

    /** NR-05 : le même, pour une IK dont le test garde la clé privée (accusés signés). */
    public static byte[] certify(JdbcClient jdbc, UUID user, byte[] ikPublic) {
        SealCertificate certificate = SealCertificate.issue(
                random(SealCertificate.SERIAL_BYTES),
                random(SealCertificate.ISSUER_KEY_ID_BYTES),
                new UserId(user),
                "titulaire",
                ikPublic,
                Instant.now().minus(Duration.ofHours(1)));
        jdbc.sql("INSERT INTO identity_certificates (serial, user_id, ik_public, not_before, not_after, cert_bytes,"
                        + " signature) VALUES (?, ?, ?, ?, ?, ?, ?)")
                .param(certificate.serial())
                .param(user)
                .param(certificate.ikPublic())
                .param(Timestamp.from(certificate.notBefore()))
                .param(Timestamp.from(certificate.notAfter()))
                .param(certificate.encode())
                .param(random(64))
                .update();
        return certificate.serial();
    }

    /** Sous-clé vivante de {@code user} pour le certificat {@code serial} ; rend son ekId. */
    public static byte[] subkey(JdbcClient jdbc, UUID user, byte[] serial) {
        byte[] ekId = random(16);
        Instant created = Instant.now().truncatedTo(ChronoUnit.MILLIS).minus(Duration.ofHours(1));
        jdbc.sql("INSERT INTO subkeys (ek_id, user_id, cert_serial, kem, ek_public, created_at, expires_at,"
                        + " binding_signature) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
                .param(ekId)
                .param(user)
                .param(serial)
                .param(SubkeyKem.X25519.wireName())
                .param(random(32))
                .param(Timestamp.from(created))
                .param(Timestamp.from(created.plus(SubkeyBinding.VALIDITY)))
                .param(random(64))
                .update();
        return ekId;
    }

    /** UUIDv7 daté de {@code at} (RFC 9562). */
    public static UUID messageIdAt(Instant at) {
        long high = (at.toEpochMilli() << 16) | 0x7000L | (RANDOM.nextInt() & 0x0FFFL);
        long low = (RANDOM.nextLong() & 0x3FFF_FFFF_FFFF_FFFFL) | 0x8000_0000_0000_0000L;
        return new UUID(high, low);
    }

    /** {@link #envelope} ou {@link #xWingEnvelope}, pour un test qui vaut pour les deux suites. */
    @FunctionalInterface
    public interface EnvelopeFactory {
        ObjectNode envelope(
                UUID messageId, UUID conversation, UUID sender, byte[] serial, Map<UUID, byte[]> recipients);
    }

    /** Enveloppe visible : une encapsulation par destinataire, vers l'ekId donné. */
    public static ObjectNode envelope(
            UUID messageId, UUID conversation, UUID sender, byte[] serial, Map<UUID, byte[]> recipients) {
        return envelope(messageId, conversation, sender, serial, recipients, "SEAL1-X25519-A256GCM-ED25519", 32);
    }

    /**
     * MSG-50, ADR 0060 : la même enveloppe en suite X-Wing, {@code enc} de 1 120 octets. Le serveur ne rapproche pas le
     * KEM des sous-clés de la suite (décision 12) : les sous-clés X25519 des fixtures conviennent.
     */
    public static ObjectNode xWingEnvelope(
            UUID messageId, UUID conversation, UUID sender, byte[] serial, Map<UUID, byte[]> recipients) {
        return envelope(messageId, conversation, sender, serial, recipients, "SEAL1-XWING-A256GCM-ED25519", 1120);
    }

    private static ObjectNode envelope(
            UUID messageId,
            UUID conversation,
            UUID sender,
            byte[] serial,
            Map<UUID, byte[]> recipients,
            String suite,
            int encBytes) {
        ObjectNode envelope = JSON.createObjectNode();
        envelope.put("v", 1);
        envelope.put("suite", suite);
        envelope.put("messageId", messageId.toString());
        envelope.put("conversationId", conversation.toString());
        envelope.put("senderId", sender.toString());
        envelope.put("senderCertSerial", Base64Url.encode(serial));
        envelope.put("nonce", Base64Url.encode(random(12)));
        envelope.put("ciphertext", Base64Url.encode(random(64)));
        ArrayNode wraps = envelope.putArray("wraps");
        recipients.forEach((recipient, ekId) -> {
            ObjectNode wrap = wraps.addObject();
            wrap.put("recipientId", recipient.toString());
            wrap.put("ekId", Base64Url.encode(ekId));
            wrap.put("enc", Base64Url.encode(random(encBytes)));
            wrap.put("wrappedCek", Base64Url.encode(random(48)));
        });
        return envelope;
    }
}

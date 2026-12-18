package fr.vlegall.seal.messaging.domain.model;

import fr.vlegall.seal.crypto.Canonical;
import fr.vlegall.seal.crypto.Digests;
import java.util.Comparator;
import java.util.List;

/**
 * CDC 9, ADR 0046 (point 2) : empreinte de l'enveloppe visible, stockée avec le message (colonne {@code
 * envelope_hash}) et reprise au lot 5 par le jeton d'horodatage.
 *
 * <pre>
 * envelopeHash = SHA-256(struct("SEAL-env-v1", u8(v), text(suite), uuid(messageId), uuid(conversationId),
 *     uuid(senderId), bytes(senderCertSerial), bytes(nonce), bytes(ciphertext), list(wrap, wraps triées par recipientId)))
 * wrap = uuid(recipientId) || bytes(ekId) || bytes(enc) || bytes(wrappedCek)
 * </pre>
 */
public final class EnvelopeHash {

    /** Ordre des octets de l'UUID, celui de son encodage canonique (et non l'ordre signé de {@code UUID.compareTo}). */
    private static final Comparator<Wrap> BY_RECIPIENT =
            Comparator.comparing(wrap -> Canonical.uuid(wrap.recipientId()), java.util.Arrays::compareUnsigned);

    private EnvelopeHash() {}

    public static byte[] of(VisibleEnvelope envelope) {
        List<Wrap> sorted = envelope.wraps().stream().sorted(BY_RECIPIENT).toList();
        return Digests.sha256(Canonical.struct(
                "SEAL-env-v1",
                Canonical.u8(VisibleEnvelope.VERSION),
                Canonical.text(envelope.suite().label()),
                Canonical.uuid(envelope.messageId()),
                Canonical.uuid(envelope.conversationId()),
                Canonical.uuid(envelope.senderId()),
                Canonical.bytes(envelope.senderCertSerial()),
                Canonical.bytes(envelope.nonce()),
                Canonical.bytes(envelope.ciphertext()),
                Canonical.list(
                        wrap -> Canonical.concat(
                                Canonical.uuid(wrap.recipientId()),
                                Canonical.bytes(wrap.ekId()),
                                Canonical.bytes(wrap.enc()),
                                Canonical.bytes(wrap.wrappedCek())),
                        sorted)));
    }
}

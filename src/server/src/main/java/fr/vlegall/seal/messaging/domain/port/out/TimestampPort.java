package fr.vlegall.seal.messaging.domain.port.out;

import fr.vlegall.seal.messaging.domain.model.MessageTimestamp;
import java.time.Instant;
import java.util.UUID;

/** NR-03 : jeton d'horodatage signé par l'Autorité, demandé au contexte {@code pki} (ADR 0049). */
public interface TimestampPort {

    MessageTimestamp stamp(
            UUID messageId,
            UUID conversationId,
            UUID senderId,
            byte[] envelopeHash,
            Instant serverReceivedAt,
            long serverSeq);
}

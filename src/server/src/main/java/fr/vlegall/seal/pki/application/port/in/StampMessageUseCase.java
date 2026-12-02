package fr.vlegall.seal.pki.application.port.in;

import java.time.Instant;
import java.util.UUID;

/**
 * NR-03 : signe le jeton d'horodatage d'un message accepté, dans la transaction qui le stocke (ADR 0049, décision 5).
 * Une heure hors milliseconde, une empreinte qui n'a pas 32 octets ou un {@code serverSeq} nul lèvent {@link
 * IllegalArgumentException}.
 */
public interface StampMessageUseCase {

    SignedTimestamp stamp(
            UUID messageId,
            UUID conversationId,
            UUID senderId,
            byte[] envelopeHash,
            Instant serverReceivedAt,
            long serverSeq);
}

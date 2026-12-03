package fr.vlegall.seal.messaging.infrastructure.pki;

import fr.vlegall.seal.messaging.domain.model.MessageTimestamp;
import fr.vlegall.seal.messaging.domain.port.out.TimestampPort;
import fr.vlegall.seal.pki.application.port.in.SignedTimestamp;
import fr.vlegall.seal.pki.application.port.in.StampMessageUseCase;
import java.time.Instant;
import java.util.UUID;
import org.springframework.stereotype.Component;

/** NR-03 : fait signer le jeton par l'Autorité, par le port d'entrée de {@code pki} (ADR 0008, règle 7). */
@Component
public class TimestampAdapter implements TimestampPort {

    private final StampMessageUseCase authority;

    public TimestampAdapter(StampMessageUseCase authority) {
        this.authority = authority;
    }

    @Override
    public MessageTimestamp stamp(
            UUID messageId,
            UUID conversationId,
            UUID senderId,
            byte[] envelopeHash,
            Instant serverReceivedAt,
            long serverSeq) {
        SignedTimestamp signed =
                authority.stamp(messageId, conversationId, senderId, envelopeHash, serverReceivedAt, serverSeq);
        return new MessageTimestamp(signed.token(), signed.signature());
    }
}

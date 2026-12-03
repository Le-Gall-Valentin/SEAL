package fr.vlegall.seal.conversations.infrastructure.web.dto;

import com.fasterxml.jackson.annotation.JsonRawValue;
import fr.vlegall.seal.conversations.domain.model.PostedMessage;
import java.time.Instant;

/**
 * CNV-04, CNV-05, ADR 0046 : un message de l'historique, ou le dernier d'une conversation ({@code lastEnvelope}).
 * L'enveloppe est recopiée en JSON, telle que la base la garde ; le client la déchiffre et la vérifie (7.7).
 */
public record MessageView(
        long serverSeq,
        Instant serverReceivedAt,
        @JsonRawValue String envelope,
        TimestampTokenView timestampToken) {

    public static MessageView of(PostedMessage message) {
        return new MessageView(
                message.serverSeq(),
                message.serverReceivedAt(),
                message.envelopeJson(),
                TimestampTokenView.of(message));
    }
}

package fr.vlegall.seal.conversations.infrastructure.web.dto;

import fr.vlegall.seal.conversations.domain.model.PostedMessage;
import java.time.Instant;
import java.util.Base64;
import tools.jackson.databind.node.JsonNodeFactory;
import tools.jackson.databind.node.ObjectNode;

/**
 * NR-03 : jeton d'horodatage d'un message, ses champs et la signature de l'Autorité (PROTOCOL.md, section 8 ; ADR
 * 0049). Dates en ISO 8601, octets en base64url sans remplissage ; le client remet les dates en millisecondes pour
 * recalculer les octets signés. Rendu par l'historique, {@code msg.ack} et {@code msg.new}.
 */
public record TimestampTokenView(
        String messageId,
        String conversationId,
        String senderId,
        String envelopeHash,
        Instant serverReceivedAt,
        long serverSeq,
        String signature) {

    private static final Base64.Encoder BASE64URL = Base64.getUrlEncoder().withoutPadding();

    public static TimestampTokenView of(PostedMessage message) {
        return new TimestampTokenView(
                message.messageId().toString(),
                message.conversationId().value().toString(),
                message.stamp().senderId().toString(),
                BASE64URL.encodeToString(message.stamp().envelopeHash()),
                message.serverReceivedAt(),
                message.serverSeq(),
                BASE64URL.encodeToString(message.stamp().signature()));
    }

    /** Pour les trames WebSocket : les mêmes champs, l'heure en ISO 8601 comme dans l'API. */
    public ObjectNode toJson() {
        ObjectNode node = JsonNodeFactory.instance.objectNode();
        node.put("messageId", messageId);
        node.put("conversationId", conversationId);
        node.put("senderId", senderId);
        node.put("envelopeHash", envelopeHash);
        node.put("serverReceivedAt", serverReceivedAt.toString());
        node.put("serverSeq", serverSeq);
        node.put("signature", signature);
        return node;
    }
}

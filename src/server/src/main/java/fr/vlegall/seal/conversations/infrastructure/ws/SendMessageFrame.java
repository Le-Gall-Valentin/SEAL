package fr.vlegall.seal.conversations.infrastructure.ws;

import fr.vlegall.seal.common.ErrorCode;
import fr.vlegall.seal.common.SealException;
import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.conversations.application.port.in.SendMessageUseCase;
import fr.vlegall.seal.conversations.domain.model.PostedMessage;
import fr.vlegall.seal.conversations.infrastructure.web.dto.TimestampTokenView;
import fr.vlegall.seal.security.ratelimit.RateLimit;
import fr.vlegall.seal.security.ratelimit.RateLimiter;
import fr.vlegall.seal.ws.application.port.in.InboundFrameHandler;
import java.util.Set;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ObjectNode;

/**
 * 7.5 (étape 8), MSG-20 à MSG-27, ADR 0046 : la trame {@code msg.send}, {@code {envelope, senderSeq}}, à laquelle le
 * serveur répond {@code msg.ack} {@code {messageId, serverSeq, serverReceivedAt, timestampToken}} (ADR 0044, décision
 * 3 ; NR-03, ADR 0049). Née d'une action de l'utilisateur, elle prolonge la session (AUTH-52, ADR 0043, point 4).
 */
@Component
public class SendMessageFrame implements InboundFrameHandler {

    static final String TYPE = "msg.send";
    static final String ACK = "msg.ack";

    /** ADR 0046 : senderSeq de 1 à 2^53 − 1, la plus grande valeur exacte d'un nombre JSON pour le client. */
    static final long MAX_SENDER_SEQ = (1L << 53) - 1;

    private static final Set<String> FIELDS = Set.of("envelope", "senderSeq");

    private final SendMessageUseCase sending;
    private final RateLimiter limiter;
    private final JsonMapper json;

    public SendMessageFrame(SendMessageUseCase sending, RateLimiter limiter, JsonMapper json) {
        this.sending = sending;
        this.limiter = limiter;
        this.json = json.rebuild().build(); // copie propre : le mappeur partagé n'est pas exposé (EI_EXPOSE_REP2)
    }

    @Override
    public String type() {
        return TYPE;
    }

    @Override
    public String replyType() {
        return ACK;
    }

    @Override
    public boolean userAction() {
        return true;
    }

    @Override
    public JsonNode handle(UserId user, JsonNode payload) {
        // MSG-26 : compté avant tout, hors transaction ; un refus porte retryAfter.
        limiter.consume(RateLimit.MESSAGES_PER_USER, user);
        if (!payload.isObject() || !Set.copyOf(payload.propertyNames()).equals(FIELDS)) {
            throw new SealException(ErrorCode.VALIDATION_FAILED);
        }
        JsonNode senderSeq = payload.get("senderSeq");
        if (!senderSeq.isIntegralNumber()
                || !senderSeq.canConvertToLong()
                || senderSeq.longValue() < 1
                || senderSeq.longValue() > MAX_SENDER_SEQ) {
            throw new SealException(ErrorCode.VALIDATION_FAILED, "senderSeq");
        }
        JsonNode envelope = payload.get("envelope");
        if (!envelope.isObject()) {
            throw new SealException(ErrorCode.VALIDATION_FAILED, "envelope");
        }
        PostedMessage posted = sending.send(user, envelope.toString(), senderSeq.longValue());
        ObjectNode ack = json.createObjectNode();
        ack.put("messageId", posted.messageId().toString());
        ack.put("serverSeq", posted.serverSeq());
        ack.put("serverReceivedAt", posted.serverReceivedAt().toString());
        ack.set("timestampToken", json.valueToTree(TimestampTokenView.of(posted))); // NR-03, 7.5 étape 8
        return ack;
    }
}

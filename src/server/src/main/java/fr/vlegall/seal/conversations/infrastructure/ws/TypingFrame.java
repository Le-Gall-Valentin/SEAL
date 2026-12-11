package fr.vlegall.seal.conversations.infrastructure.ws;

import fr.vlegall.seal.common.ErrorCode;
import fr.vlegall.seal.common.SealException;
import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.common.web.CanonicalUuid;
import fr.vlegall.seal.conversations.application.port.in.TypingUseCase;
import fr.vlegall.seal.conversations.domain.model.ConversationId;
import fr.vlegall.seal.ws.application.port.in.InboundFrameHandler;
import java.util.Set;
import java.util.UUID;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.node.JsonNodeFactory;

/**
 * CNV-09, 12.2, ADR 0056 (décision 7) : la trame {@code typing} {@code {conversationId}}, accusée par {@code ack}.
 * Éphémère, ni stockée ni signée ; envoyée en écrivant, elle n'est pas une action qui prolonge la session (AUTH-52).
 */
@Component
public class TypingFrame implements InboundFrameHandler {

    static final String TYPE = "typing";

    private static final Set<String> FIELDS = Set.of("conversationId");

    private final TypingUseCase typing;

    public TypingFrame(TypingUseCase typing) {
        this.typing = typing;
    }

    @Override
    public String type() {
        return TYPE;
    }

    @Override
    public boolean userAction() {
        return false;
    }

    @Override
    public JsonNode handle(UserId user, JsonNode payload) {
        if (!payload.isObject() || !Set.copyOf(payload.propertyNames()).equals(FIELDS)) {
            throw new SealException(ErrorCode.VALIDATION_FAILED);
        }
        JsonNode id = payload.get("conversationId");
        // ADR 0006 : la seule forme canonique, comme les autres trames.
        UUID conversation = CanonicalUuid.parse(id.isString() ? id.asString() : "")
                .orElseThrow(() -> new SealException(ErrorCode.VALIDATION_FAILED, "conversationId"));
        typing.typing(user, new ConversationId(conversation));
        return JsonNodeFactory.instance.objectNode();
    }
}

package fr.vlegall.seal.conversations.infrastructure.ws;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;

import fr.vlegall.seal.common.ErrorCode;
import fr.vlegall.seal.common.SealException;
import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.common.web.Base64Url;
import fr.vlegall.seal.conversations.application.port.in.SendMessageUseCase;
import fr.vlegall.seal.security.ratelimit.RateLimit;
import fr.vlegall.seal.security.ratelimit.RateLimiter;
import fr.vlegall.seal.support.TestMessages;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.HashMap;
import java.util.Map;
import java.util.UUID;
import java.util.function.Consumer;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ObjectNode;

class SendMessageFrameTest {

    private static final JsonMapper JSON = JsonMapper.builder().build();
    private static final UserId USER = new UserId(UUID.randomUUID());

    private final SendMessageUseCase sending = mock(SendMessageUseCase.class);
    private final RateLimiter limiter = mock(RateLimiter.class);
    private final SendMessageFrame frame = new SendMessageFrame(sending, limiter, JSON);

    private static ObjectNode payload(Consumer<ObjectNode> change) {
        ObjectNode payload = JSON.createObjectNode();
        payload.putObject("envelope");
        payload.put("senderSeq", 1);
        change.accept(payload);
        return payload;
    }

    @Test
    @DisplayName("TRN-14, AUTH-52, ADR 0044 (décision 3) : msg.send répond msg.ack et prolonge la session")
    void trn14TypeAckAndUserAction() {
        assertThat(frame.type()).isEqualTo("msg.send");
        assertThat(frame.replyType()).isEqualTo("msg.ack");
        assertThat(frame.userAction()).isTrue();
    }

    @Test
    @DisplayName(
            "ADR 0046 : champ en plus ou manquant, senderSeq hors bornes, texte ou décimal, enveloppe non objet : VALIDATION_FAILED")
    void adr0046MalformedPayloads() {
        for (ObjectNode payload : new ObjectNode[] {
            payload(p -> p.put("extra", 1)),
            payload(p -> p.remove("senderSeq")),
            payload(p -> p.put("senderSeq", 0)),
            payload(p -> p.put("senderSeq", 1L << 53)),
            payload(p -> p.put("senderSeq", "1")),
            payload(p -> p.put("senderSeq", 1.5)),
            payload(p -> p.put("envelope", "{}"))
        }) {
            assertThatThrownBy(() -> frame.handle(USER, payload))
                    .isInstanceOf(SealException.class)
                    .extracting(e -> ((SealException) e).code())
                    .isEqualTo(ErrorCode.VALIDATION_FAILED);
        }
        verifyNoInteractions(sending);
    }

    @Test
    @DisplayName("MSG-26 : chaque msg.send compte, même refusé ensuite")
    void msg26EveryAttemptCounts() {
        assertThatThrownBy(() -> frame.handle(USER, payload(p -> p.put("senderSeq", 0))))
                .isInstanceOf(SealException.class);

        verify(limiter).consume(RateLimit.MESSAGES_PER_USER, USER);
    }

    @Test
    @DisplayName(
            "MSG-21, TRN-13, ADR 0044 (décision 11) : la plus grande enveloppe permise tient, trame comprise, dans 64 Kio")
    void msg21LargestEnvelopeFitsInAFrame() {
        assertThat(largestFrame(TestMessages::envelope)).hasSizeLessThanOrEqualTo(64 * 1024);
    }

    @Test
    @DisplayName(
            "MSG-21, MSG-50, TRN-13, ADR 0060 (décision 5) : la plus grande enveloppe X-Wing dépasse 64 Kio et tient,"
                    + " trame comprise, dans 128 Kio")
    void msg50LargestXWingEnvelopeFitsInAFrame() {
        assertThat(largestFrame(TestMessages::xWingEnvelope))
                .hasSizeGreaterThan(64 * 1024)
                .hasSizeLessThanOrEqualTo(128 * 1024);
    }

    /** Octets UTF-8 de la plus grande trame msg.send : 50 encapsulations, chiffré maximal, champs à leur borne. */
    private static byte[] largestFrame(TestMessages.EnvelopeFactory factory) {
        Map<UUID, byte[]> wraps = new HashMap<>();
        for (int i = 0; i < 50; i++) {
            wraps.put(UUID.randomUUID(), new byte[16]);
        }
        ObjectNode envelope = factory.envelope(
                TestMessages.messageIdAt(Instant.now()), UUID.randomUUID(), UUID.randomUUID(), new byte[16], wraps);
        envelope.put("ciphertext", Base64Url.encode(new byte[24 * 1024]));
        ObjectNode message = JSON.createObjectNode();
        message.put("type", "msg.send");
        message.put("id", "x".repeat(64));
        ObjectNode payload = message.putObject("payload");
        payload.set("envelope", envelope);
        payload.put("senderSeq", SendMessageFrame.MAX_SENDER_SEQ);
        return message.toString().getBytes(StandardCharsets.UTF_8);
    }
}

package fr.vlegall.seal.conversations.domain.model;

import static org.assertj.core.api.Assertions.assertThat;

import fr.vlegall.seal.common.UserId;
import java.time.Instant;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

@DisplayName("SEC-21 : un message ne s'écrit jamais en entier dans un journal")
class MessageRecordsTest {

    private static final String ENVELOPE = "{\"ciphertext\":\"c2VjcmV0LWNoaWZmcmU\"}";
    private static final UUID MESSAGE = UUID.fromString("0192f7a2-3c4d-7e5f-8a6b-1c2d3e4f5a6b");
    private static final ConversationId CONVERSATION =
            new ConversationId(UUID.fromString("0193a1b2-0000-7000-8000-000000000001"));

    @Test
    @DisplayName("SEC-21 : toString d'un message sortant ou posté nomme ses identifiants, pas son enveloppe")
    void sec21ToStringOmitsTheEnvelope() {
        UserId sender = new UserId(UUID.fromString("0192f7a1-0000-7000-8000-0000000000a1"));
        String outgoing = new OutgoingMessage(MESSAGE, CONVERSATION, sender, Set.of(sender), 3, ENVELOPE).toString();
        String posted = new PostedMessage(
                        MESSAGE,
                        CONVERSATION,
                        7,
                        Instant.EPOCH,
                        ENVELOPE,
                        new MessageStamp(MESSAGE, new byte[32], new byte[64]))
                .toString();

        assertThat(outgoing).contains(MESSAGE.toString()).doesNotContain("ciphertext");
        assertThat(posted).contains(MESSAGE.toString()).contains("serverSeq=7").doesNotContain("ciphertext");
    }
}

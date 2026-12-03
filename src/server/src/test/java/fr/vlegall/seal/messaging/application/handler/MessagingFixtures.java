package fr.vlegall.seal.messaging.application.handler;

import fr.vlegall.seal.messaging.domain.model.Message;
import fr.vlegall.seal.messaging.domain.model.MessageTimestamp;
import java.time.Instant;
import java.util.UUID;

/** Messages de test pour les handlers de lecture du contexte {@code messaging}. */
final class MessagingFixtures {

    static final UUID CONVERSATION = UUID.fromString("0193a1b2-0000-7000-8000-000000000001");
    static final UUID OTHER = UUID.fromString("0193a1b2-0000-7000-8000-000000000002");
    static final UUID ALICE = UUID.fromString("0192f7a1-0000-7000-8000-0000000000a1");
    static final UUID BOB = UUID.fromString("0192f7a1-0000-7000-8000-0000000000b1");
    static final Instant NOW = Instant.parse("2026-11-28T12:00:00Z");

    private MessagingFixtures() {}

    static Message message(UUID conversation, long serverSeq, UUID sender, long senderSeq, Instant at) {
        return new Message(
                UUID.randomUUID(),
                conversation,
                serverSeq,
                sender,
                senderSeq,
                new byte[16],
                "{\"n\":" + serverSeq + "}",
                new byte[32],
                at,
                new MessageTimestamp(new byte[] {1}, new byte[64]));
    }

    /** Messages 1 à {@code count} de {@link #CONVERSATION} : Alice aux impairs, Bob aux pairs. */
    static void fill(InMemoryMessages messages, int count) {
        for (int seq = 1; seq <= count; seq++) {
            messages.store(message(CONVERSATION, seq, seq % 2 == 1 ? ALICE : BOB, seq, NOW.plusSeconds(seq)));
        }
    }
}

package fr.vlegall.seal.friends.infrastructure.web;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.conversations.application.port.in.SendMessageUseCase;
import fr.vlegall.seal.support.AuthClient;
import fr.vlegall.seal.support.MutableClock;
import fr.vlegall.seal.support.RecordingMailSender;
import fr.vlegall.seal.support.SealIntegrationTest;
import fr.vlegall.seal.support.TestAccount;
import fr.vlegall.seal.support.TestMessages;
import fr.vlegall.seal.support.TestRelations;
import java.util.HashMap;
import java.util.Map;
import java.util.UUID;
import java.util.stream.StreamSupport;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.MockMvc;
import tools.jackson.databind.JsonNode;

/** FRD-10, ADR 0046 : statistiques d'interaction, comptées sur la conversation directe avec chaque ami. */
@SealIntegrationTest
class InteractionStatsIT {

    @Autowired
    private MockMvc mvc;

    @Autowired
    private RecordingMailSender mail;

    @Autowired
    private MutableClock clock;

    @Autowired
    private JdbcClient jdbc;

    @Autowired
    private SendMessageUseCase sending;

    private final Map<UUID, byte[]> serials = new HashMap<>();
    private final Map<UUID, byte[]> ekIds = new HashMap<>();

    @AfterEach
    void reset() {
        mail.reset();
        clock.reset();
    }

    private TestAccount account(String prefix) throws Exception {
        TestAccount account = TestAccount.fresh(mvc, mail, prefix);
        byte[] serial = TestMessages.certify(jdbc, account.id);
        serials.put(account.id, serial);
        ekIds.put(account.id, TestMessages.subkey(jdbc, account.id, serial));
        return account;
    }

    private void send(TestAccount sender, UUID conversation, long senderSeq, TestAccount... recipients) {
        Map<UUID, byte[]> wraps = new HashMap<>();
        for (TestAccount recipient : recipients) {
            wraps.put(recipient.id, ekIds.get(recipient.id));
        }
        sending.send(
                new UserId(sender.id),
                TestMessages.envelope(
                                TestMessages.messageIdAt(clock.instant()),
                                conversation,
                                sender.id,
                                serials.get(sender.id),
                                wraps)
                        .toString(),
                senderSeq);
    }

    private JsonNode friend(TestAccount viewer, UUID friend) throws Exception {
        JsonNode page = AuthClient.body(mvc.perform(viewer.safe(get("/api/v1/friends")))
                .andExpect(status().isOk())
                .andReturn());
        return StreamSupport.stream(page.get("items").spliterator(), false)
                .filter(item -> item.get("userId").asString().equals(friend.toString()))
                .findFirst()
                .orElseThrow();
    }

    @Test
    @DisplayName("FRD-10 : les messages de la directe, dans les deux sens, comptent ; ceux d'un groupe commun, non")
    void frd10CountsTheDirectConversation() throws Exception {
        TestAccount alice = account("stata");
        TestAccount bob = account("statb");
        TestAccount carol = account("statc");
        TestRelations.befriend(jdbc, alice.id, bob.id);
        TestRelations.befriend(jdbc, alice.id, carol.id);
        UUID direct = TestRelations.direct(jdbc, alice.id, bob.id);
        UUID group = TestRelations.group(jdbc, alice.id, bob.id, carol.id);
        send(alice, direct, 1, alice, bob);
        send(bob, direct, 1, alice, bob);
        send(alice, direct, 2, alice, bob);
        send(alice, group, 1, alice, bob, carol);

        JsonNode bobSeenByAlice = friend(alice, bob.id);
        assertThat(bobSeenByAlice.get("interactionCount30d").intValue()).isEqualTo(3);
        assertThat(bobSeenByAlice.get("lastInteractionAt").isString()).isTrue();
        assertThat(friend(bob, alice.id).get("interactionCount30d").intValue()).isEqualTo(3);
        JsonNode carolSeenByAlice = friend(alice, carol.id);
        assertThat(carolSeenByAlice.get("interactionCount30d").intValue()).isZero();
        assertThat(carolSeenByAlice.get("lastInteractionAt").isNull()).isTrue();
    }
}

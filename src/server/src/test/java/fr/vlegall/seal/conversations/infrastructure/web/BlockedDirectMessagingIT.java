package fr.vlegall.seal.conversations.infrastructure.web;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import fr.vlegall.seal.common.SealException;
import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.conversations.application.port.in.SendMessageUseCase;
import fr.vlegall.seal.support.MutableClock;
import fr.vlegall.seal.support.RecordingMailSender;
import fr.vlegall.seal.support.SealIntegrationTest;
import fr.vlegall.seal.support.TestAccount;
import fr.vlegall.seal.support.TestGroups;
import fr.vlegall.seal.support.TestMessages;
import fr.vlegall.seal.support.TestRelations;
import java.util.HashMap;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.MockMvc;

/** FRD-12, ADR 0056 (décision 6) : après un blocage, la directe existante ne reçoit plus rien ; les groupes, si. */
@SealIntegrationTest
class BlockedDirectMessagingIT {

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
    private final Map<UUID, byte[]> subkeys = new HashMap<>();

    @AfterEach
    void reset() {
        mail.reset();
        clock.reset();
    }

    private TestAccount account(TestGroups groups, String prefix) throws Exception {
        TestAccount account = TestAccount.fresh(mvc, mail, prefix);
        byte[] serial = groups.signer(account.id).serial();
        serials.put(account.id, serial);
        subkeys.put(account.id, TestMessages.subkey(jdbc, account.id, serial));
        return account;
    }

    /** Le numéro attribué par le serveur, ou le code du refus. */
    private String send(TestAccount sender, UUID conversation, long seq, Set<UUID> recipients) {
        Map<UUID, byte[]> wraps = recipients.stream().collect(Collectors.toMap(id -> id, subkeys::get));
        try {
            sending.send(
                    new UserId(sender.id),
                    TestMessages.envelope(
                                    TestMessages.messageIdAt(clock.instant()),
                                    conversation,
                                    sender.id,
                                    serials.get(sender.id),
                                    wraps)
                            .toString(),
                    seq);
            return "OK";
        } catch (SealException refused) {
            return refused.code().name();
        }
    }

    @Test
    @DisplayName(
            "FRD-12 : après le blocage, ni le bloqué ni l'auteur n'écrivent dans la directe ; elle reste lisible et"
                    + " le groupe commun reste ouvert")
    void frd12TheExistingDirectIsClosedBothWays() throws Exception {
        TestGroups groups = new TestGroups(mvc, jdbc, clock);
        TestAccount alice = account(groups, "bda");
        TestAccount bob = account(groups, "bdb");
        TestRelations.befriend(jdbc, alice.id, bob.id);
        UUID direct = TestRelations.direct(jdbc, alice.id, bob.id);
        UUID group = TestRelations.group(jdbc, alice.id, bob.id);
        Set<UUID> both = Set.of(alice.id, bob.id);
        assertThat(send(bob, direct, 1, both)).isEqualTo("OK");

        mvc.perform(alice.unsafe(post("/api/v1/account/blocks"), Map.of("userId", bob.id.toString())))
                .andExpect(status().isNoContent());

        assertThat(send(bob, direct, 2, both)).isEqualTo("NOT_FRIENDS");
        assertThat(send(alice, direct, 1, both)).isEqualTo("NOT_FRIENDS");
        assertThat(send(bob, group, 3, both)).isEqualTo("OK");
        mvc.perform(bob.safe(get("/api/v1/conversations/" + direct + "/messages")))
                .andExpect(status().isOk());
    }
}

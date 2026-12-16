package fr.vlegall.seal.conversations.infrastructure.persistence;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.conversations.domain.model.ConversationId;
import fr.vlegall.seal.conversations.domain.model.SignedGroupOp;
import fr.vlegall.seal.conversations.domain.port.out.GroupOpRepository;
import fr.vlegall.seal.support.MutableClock;
import fr.vlegall.seal.support.RecordingMailSender;
import fr.vlegall.seal.support.SealIntegrationTest;
import fr.vlegall.seal.support.TestAccount;
import fr.vlegall.seal.support.TestGroups;
import fr.vlegall.seal.support.TestRelations;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.MockMvc;

/**
 * CNV-07, ADR 0056 (décision 30), ADR 0057 (décision 11) : les colonnes {@code op_type} et {@code targets} du journal,
 * et la lecture d'un groupe quitté bornée à l'opération de départ du lecteur.
 */
@SealIntegrationTest
@DisplayName("CNV-07 : journal d'un groupe quitté, lu jusqu'au départ")
class GroupJournalReadIT {

    @Autowired
    private MockMvc mvc;

    @Autowired
    private RecordingMailSender mail;

    @Autowired
    private MutableClock clock;

    @Autowired
    private JdbcClient jdbc;

    @Autowired
    private GroupOpRepository journal;

    private TestGroups groups;

    @BeforeEach
    void setUp() {
        groups = new TestGroups(mvc, jdbc, clock);
    }

    private TestAccount account(String prefix) throws Exception {
        TestAccount account = TestAccount.fresh(mvc, mail, prefix);
        groups.signer(account.id);
        return account;
    }

    private List<Long> readableSeqs(TestAccount reader, UUID group) {
        Map<ConversationId, List<SignedGroupOp>> chains =
                journal.chainsUpToDeparture(new UserId(reader.id), List.of(new ConversationId(group)));
        return chains.getOrDefault(new ConversationId(group), List.of()).stream()
                .map(signed -> signed.op().seq())
                .toList();
    }

    @Test
    @DisplayName("CNV-07, ADR 0057 (décision 11) : chaque opération gardée porte son type et ses cibles en colonnes")
    void adr0057ColumnsMirrorTheOperation() throws Exception {
        TestAccount alice = account("gja");
        TestAccount bob = account("gjb");
        TestAccount carol = account("gjc");
        UUID group = TestRelations.group(jdbc, alice.id, bob.id, carol.id);
        groups.journal(group, alice.id, bob.id, carol.id);
        groups.leave(bob, group).andExpect(status().isNoContent());
        groups.remove(alice, group, carol.id).andExpect(status().isNoContent());

        assertThat(jdbc.sql("SELECT op_type || ':' || cardinality(targets) FROM group_ops WHERE conversation_id = ?"
                                + " ORDER BY seq")
                        .param(group)
                        .query(String.class)
                        .list())
                .containsExactly("CREATE:3", "LEAVE:0", "REMOVE:1");
        assertThat(jdbc.sql("SELECT targets[1] FROM group_ops WHERE conversation_id = ? AND seq = 3")
                        .param(group)
                        .query(UUID.class)
                        .single())
                .isEqualTo(carol.id);
    }

    @Test
    @DisplayName("CNV-07, ADR 0056 (décision 30) : rien d'après le départ n'est lu, qu'il soit LEAVE ou REMOVE")
    void cnv07ReadStopsAtTheDeparture() throws Exception {
        TestAccount alice = account("gda");
        TestAccount bob = account("gdb");
        TestAccount carol = account("gdc");
        UUID group = TestRelations.group(jdbc, alice.id, bob.id, carol.id);
        groups.journal(group, alice.id, bob.id, carol.id);
        groups.leave(bob, group).andExpect(status().isNoContent());
        groups.rename(alice, group, "Après").andExpect(status().isOk());
        groups.remove(alice, group, carol.id).andExpect(status().isNoContent());
        groups.rename(alice, group, "Encore après").andExpect(status().isOk());

        assertThat(readableSeqs(bob, group)).containsExactly(1L, 2L);
        assertThat(readableSeqs(carol, group)).containsExactly(1L, 2L, 3L, 4L);
    }

    @Test
    @DisplayName("CNV-07 : un membre revenu après son départ, un membre actif ou un étranger ne lisent rien par cette"
            + " voie (échec fermé)")
    void cnv07NoDepartureReadsNothing() throws Exception {
        TestAccount alice = account("gna");
        TestAccount bob = account("gnb");
        TestAccount dave = account("gnd");
        TestRelations.befriend(jdbc, alice.id, bob.id);
        UUID group = TestRelations.group(jdbc, alice.id, bob.id);
        groups.journal(group, alice.id, bob.id);
        groups.leave(bob, group).andExpect(status().isNoContent());
        groups.add(alice, group, List.of(bob.id)).andExpect(status().isOk());

        assertThat(readableSeqs(bob, group)).isEmpty();
        assertThat(readableSeqs(alice, group)).isEmpty();
        assertThat(readableSeqs(dave, group)).isEmpty();
    }

    @Test
    @DisplayName(
            "CNV-07, ADR 0057 (décision 11) : parti, revenu puis retiré, le lecteur lit jusqu'à son dernier départ")
    void cnv07ReadStopsAtTheLastDeparture() throws Exception {
        TestAccount alice = account("gla");
        TestAccount bob = account("glb");
        TestRelations.befriend(jdbc, alice.id, bob.id);
        UUID group = TestRelations.group(jdbc, alice.id, bob.id);
        groups.journal(group, alice.id, bob.id);
        groups.leave(bob, group).andExpect(status().isNoContent());
        groups.add(alice, group, List.of(bob.id)).andExpect(status().isOk());
        groups.rename(alice, group, "Second").andExpect(status().isOk());
        groups.remove(alice, group, bob.id).andExpect(status().isNoContent());
        groups.rename(alice, group, "Après").andExpect(status().isOk());

        assertThat(readableSeqs(bob, group)).containsExactly(1L, 2L, 3L, 4L, 5L);
    }
}

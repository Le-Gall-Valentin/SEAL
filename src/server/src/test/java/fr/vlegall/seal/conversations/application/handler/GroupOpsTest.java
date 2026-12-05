package fr.vlegall.seal.conversations.application.handler;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.conversations.domain.model.ConversationException;
import fr.vlegall.seal.conversations.domain.model.ConversationId;
import fr.vlegall.seal.conversations.domain.model.GroupOpSignature;
import fr.vlegall.seal.conversations.domain.model.GroupOpType;
import java.time.Duration;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/** GRP-10, GRP-11 (ADR 0051, décision 4) : vérification d'une opération de groupe signée, dans l'ordre. */
@DisplayName("GRP-10 : contrôles d'une opération de groupe")
class GroupOpsTest {

    private final InMemoryConversations store = new InMemoryConversations();
    private final GroupOps ops = store.groupOps();
    private final UserId alice = store.person("alice");
    private final UserId bob = store.person("bob");
    private final ConversationId group = new ConversationId(UUID.randomUUID());

    private List<UserId> both() {
        return InMemoryConversations.sorted(alice, bob);
    }

    @Test
    @DisplayName("GRP-10 : une opération signée par la clé de son acteur, bien chaînée, est vérifiée puis journalisée")
    void grp10SignedOpIsVerifiedThenRecorded() {
        GroupOps.Verified create = ops.verify(
                group,
                alice,
                GroupOpType.CREATE,
                both(),
                "Ski",
                store.sign(alice, group, GroupOpType.CREATE, both(), "Ski"));
        ops.record(create);

        assertThat(create.after().admin()).contains(alice);
        assertThat(store.journal(group)).hasSize(1);
        GroupOps.Verified leave = ops.verify(
                group, bob, GroupOpType.LEAVE, List.of(), "", store.sign(bob, group, GroupOpType.LEAVE, List.of(), ""));
        assertThat(leave.before().orElseThrow().arrivals()).containsKey(bob);
        assertThat(leave.after().arrivals()).doesNotContainKey(bob);
    }

    @Test
    @DisplayName("GRP-10 : une opération qui ne décrit pas sa route (autres cibles, autre nom) ne se vérifie pas")
    void grp10OpMustDescribeItsRoute() {
        GroupOpSignature signed = store.sign(alice, group, GroupOpType.CREATE, both(), "Ski");

        assertThatThrownBy(() -> ops.verify(group, alice, GroupOpType.CREATE, both(), "Autre", signed))
                .isInstanceOf(ConversationException.InvalidSignature.class);
        // Le certificat d'Alice n'est pas celui de Bob : il est introuvable pour lui (ADR 0051, décision 4).
        assertThatThrownBy(() -> ops.verify(group, bob, GroupOpType.CREATE, both(), "Ski", signed))
                .isExactlyInstanceOf(ConversationException.KeyNotFound.class);
    }

    @Test
    @DisplayName("GRP-10 : at à plus de 5 minutes de l'horloge du serveur donne VALIDATION_FAILED")
    void grp10ClockSkewIsRefused() {
        GroupOpSignature late = store.sign(alice, group, GroupOpType.CREATE, both(), "Ski", Duration.ofMinutes(6));

        assertThatThrownBy(() -> ops.verify(group, alice, GroupOpType.CREATE, both(), "Ski", late))
                .isInstanceOf(ConversationException.InvalidOp.class);
    }

    @Test
    @DisplayName("MSG-25, ADR 0053 (décision 12) : un at à exactement 5 minutes de l'horloge du serveur est refusé")
    void adr0053ExactlyFiveMinutesIsRefused() {
        GroupOpSignature edge = store.sign(alice, group, GroupOpType.CREATE, both(), "Ski", Duration.ofMinutes(5));

        assertThatThrownBy(() -> ops.verify(group, alice, GroupOpType.CREATE, both(), "Ski", edge))
                .isInstanceOf(ConversationException.InvalidOp.class);
    }

    @Test
    @DisplayName("GRP-10 : certificat inconnu, KEY_NOT_FOUND ; révoqué, CERTIFICATE_REVOKED")
    void grp10CertificateMustBeTheActorsCurrentOne() {
        GroupOpSignature signed = store.sign(alice, group, GroupOpType.CREATE, both(), "Ski");
        store.revoke(alice);
        assertThatThrownBy(() -> ops.verify(group, alice, GroupOpType.CREATE, both(), "Ski", signed))
                .isInstanceOf(ConversationException.CertificateRevoked.class);

        GroupOpSignature unknown = store.sign(bob, group, GroupOpType.CREATE, both(), "Ski");
        assertThatThrownBy(() -> ops.verify(group, alice, GroupOpType.CREATE, both(), "Ski", unknown))
                .isInstanceOf(ConversationException.KeyNotFound.class);
    }

    @Test
    @DisplayName(
            "GRP-11 : une opération au seq déjà pris, ou un CREATE sur un identifiant existant, donne STALE_GROUP_STATE")
    void grp11StaleOpsAreRefused() {
        ops.record(ops.verify(
                group,
                alice,
                GroupOpType.CREATE,
                both(),
                "Ski",
                store.sign(alice, group, GroupOpType.CREATE, both(), "Ski")));
        GroupOpSignature first = store.sign(bob, group, GroupOpType.LEAVE, List.of(), "");
        GroupOpSignature second = store.sign(alice, group, GroupOpType.RENAME, List.of(), "Autre");
        ops.record(ops.verify(group, bob, GroupOpType.LEAVE, List.of(), "", first));

        assertThatThrownBy(() -> ops.verify(group, alice, GroupOpType.RENAME, List.of(), "Autre", second))
                .isInstanceOf(ConversationException.StaleGroupState.class);
        assertThatThrownBy(() -> ops.verify(
                        group,
                        alice,
                        GroupOpType.CREATE,
                        both(),
                        "Ski",
                        store.sign(alice, group, GroupOpType.CREATE, both(), "Ski")))
                .isInstanceOf(ConversationException.StaleGroupState.class);
    }

    @Test
    @DisplayName("GRP-11 : deux opérations vérifiées au même seq, une seule s'écrit")
    void grp11SecondRecordAtTheSameSeqIsStale() {
        GroupOps.Verified create = ops.verify(
                group,
                alice,
                GroupOpType.CREATE,
                both(),
                "Ski",
                store.sign(alice, group, GroupOpType.CREATE, both(), "Ski"));
        ops.record(create);

        assertThatThrownBy(() -> ops.record(create)).isInstanceOf(ConversationException.StaleGroupState.class);
    }

    @Test
    @DisplayName("GRP-10 : l'opération est annoncée aux membres d'avant et d'après, le partant compris")
    void grp10OpIsAnnouncedToMembersBeforeAndAfter() {
        ops.record(ops.verify(
                group,
                alice,
                GroupOpType.CREATE,
                both(),
                "Ski",
                store.sign(alice, group, GroupOpType.CREATE, both(), "Ski")));
        GroupOps.Verified leave = ops.verify(
                group, bob, GroupOpType.LEAVE, List.of(), "", store.sign(bob, group, GroupOpType.LEAVE, List.of(), ""));
        ops.record(leave);
        ops.announce(leave);

        assertThat(store.announced.getLast().audience()).containsExactlyInAnyOrder(alice, bob);
    }

    @Test
    @DisplayName("GRP-11, ADR 0051 (décision 7) : une action sur un groupe sans journal, même bien signée, est périmée")
    void adr0051ActionOnAGroupWithoutJournalIsStale() {
        ops.record(ops.verify(
                group,
                alice,
                GroupOpType.CREATE,
                both(),
                "Ski",
                store.sign(alice, group, GroupOpType.CREATE, both(), "Ski")));
        GroupOpSignature rename = store.sign(alice, group, GroupOpType.RENAME, List.of(), "Autre");
        store.dropJournal(group);

        assertThatThrownBy(() -> ops.verify(group, alice, GroupOpType.RENAME, List.of(), "Autre", rename))
                .isExactlyInstanceOf(ConversationException.StaleGroupState.class);
    }
}

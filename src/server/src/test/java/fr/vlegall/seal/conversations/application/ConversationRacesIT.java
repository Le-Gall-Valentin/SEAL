package fr.vlegall.seal.conversations.application;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.conversations.application.port.in.AddMembersUseCase;
import fr.vlegall.seal.conversations.application.port.in.CreateGroupUseCase;
import fr.vlegall.seal.conversations.application.port.in.ExcludeMemberUseCase;
import fr.vlegall.seal.conversations.application.port.in.LeaveConversationUseCase;
import fr.vlegall.seal.conversations.domain.model.ConversationException;
import fr.vlegall.seal.conversations.domain.model.ConversationId;
import fr.vlegall.seal.conversations.domain.model.GroupOpSignature;
import fr.vlegall.seal.conversations.domain.model.GroupOpType;
import fr.vlegall.seal.support.LockWaits;
import fr.vlegall.seal.support.Race;
import fr.vlegall.seal.support.SealIntegrationTest;
import fr.vlegall.seal.support.TestGroups;
import fr.vlegall.seal.support.TestRelations;
import java.time.Clock;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.stream.IntStream;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.RepeatedTest;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * GRP-03, GRP-11, CNV-06, A06 : courses entre actions de groupe signées, sous le verrou de la conversation (ADR 0039,
 * ADR 0051). Deux opérations signées au même {@code seq} ne passent jamais toutes deux.
 */
@SealIntegrationTest
class ConversationRacesIT {

    @Autowired
    private JdbcClient jdbc;

    @Autowired
    private CreateGroupUseCase groups;

    @Autowired
    private AddMembersUseCase add;

    @Autowired
    private ExcludeMemberUseCase exclude;

    @Autowired
    private LeaveConversationUseCase leave;

    @Autowired
    private TransactionTemplate transactions;

    @Autowired
    private Clock clock;

    private TestGroups signing;

    @BeforeEach
    void signers() {
        signing = new TestGroups(jdbc, clock);
    }

    /** CREATE signé par {@code admin}, avec un identifiant neuf (ADR 0051, décision 1). */
    private ConversationId create(UserId admin, Set<UserId> members) {
        UUID id = signing.newId();
        List<UUID> targets = new ArrayList<>(members.stream().map(UserId::value).toList());
        targets.add(admin.value());
        return groups.create(
                        admin,
                        new ConversationId(id),
                        "Ski",
                        members,
                        signing.signature(admin.value(), id, GroupOpType.CREATE, targets, "Ski"))
                .id();
    }

    private GroupOpSignature sign(UserId actor, ConversationId id, GroupOpType type, Set<UserId> targets) {
        return signing.signature(
                actor.value(),
                id.value(),
                type,
                targets.stream().map(UserId::value).toList(),
                "");
    }

    private UserId user() {
        return new UserId(TestRelations.activeUser(jdbc));
    }

    private Set<UserId> friendsOf(UserId user, int count) {
        Set<UserId> friends = new HashSet<>();
        IntStream.range(0, count).forEach(i -> {
            UserId friend = user();
            TestRelations.befriend(jdbc, user.value(), friend.value());
            friends.add(friend);
        });
        return friends;
    }

    private List<String> activeRoles(ConversationId id) {
        return jdbc.sql("SELECT role FROM conversation_members WHERE conversation_id = ? AND left_at IS NULL")
                .param(id.value())
                .query(String.class)
                .list();
    }

    private boolean isActive(ConversationId id, UserId user) {
        return jdbc.sql("SELECT EXISTS (SELECT 1 FROM conversation_members WHERE conversation_id = ? AND user_id = ?"
                        + " AND left_at IS NULL)")
                .param(id.value())
                .param(user.value())
                .query(Boolean.class)
                .single();
    }

    @RepeatedTest(3)
    @DisplayName("GRP-11, A06 : deux ajouts signés au même seq, en même temps : un seul passe, l'autre est périmé")
    void grp11ConcurrentAdditionsAtTheSameSeqOnlyOnePasses() throws Exception {
        UserId admin = user();
        ConversationId id = create(admin, friendsOf(admin, 2));
        List<Set<UserId>> batches = List.of(friendsOf(admin, 2), friendsOf(admin, 2));
        List<GroupOpSignature> signed = batches.stream()
                .map(batch -> sign(admin, id, GroupOpType.ADD, batch))
                .toList();

        List<String> outcomes = Race.run(2, i -> {
            try {
                add.admit(admin, id, batches.get(i), signed.get(i));
                return "ajouté";
            } catch (ConversationException.StaleGroupState e) {
                return "périmé";
            }
        });

        assertThat(outcomes).containsExactlyInAnyOrder("ajouté", "périmé");
        assertThat(activeRoles(id)).hasSize(5);
        assertThat(jdbc.sql("SELECT count(*) FROM group_ops WHERE conversation_id = ?")
                        .param(id.value())
                        .query(Long.class)
                        .single())
                .isEqualTo(2);
    }

    @RepeatedTest(3)
    @DisplayName("GRP-11, ADR 0051 (décision 1), A06 : deux CREATE au même identifiant, en même temps : un seul crée le"
            + " groupe, l'autre est périmé ; une seule opération journalisée")
    void adr0051ConcurrentCreatesOnTheSameIdOnlyOnePasses() throws Exception {
        UUID id = signing.newId();
        List<UserId> creators = List.of(user(), user());
        List<Set<UserId>> members =
                creators.stream().map(creator -> friendsOf(creator, 1)).toList();
        List<GroupOpSignature> signed = IntStream.range(0, 2)
                .mapToObj(i -> {
                    List<UUID> targets = new ArrayList<>(
                            members.get(i).stream().map(UserId::value).toList());
                    targets.add(creators.get(i).value());
                    return signing.signature(creators.get(i).value(), id, GroupOpType.CREATE, targets, "Ski");
                })
                .toList();

        List<String> outcomes = Race.run(2, i -> {
            try {
                groups.create(creators.get(i), new ConversationId(id), "Ski", members.get(i), signed.get(i));
                return "créé";
            } catch (ConversationException.StaleGroupState e) {
                return "périmé";
            }
        });

        assertThat(outcomes).containsExactlyInAnyOrder("créé", "périmé");
        assertThat(jdbc.sql("SELECT count(*) FROM group_ops WHERE conversation_id = ?")
                        .param(id)
                        .query(Long.class)
                        .single())
                .isEqualTo(1);
    }

    @RepeatedTest(3)
    @DisplayName("GRP-03, GRP-11, A06 : l'administrateur et son successeur partent ensemble ; un seul départ passe et"
            + " le groupe garde un administrateur")
    void grp03AdminAndSuccessorLeavingTogetherKeepOneAdmin() throws Exception {
        UserId admin = user();
        List<UserId> members =
                friendsOf(admin, 2).stream().sorted(UserId.POSTGRES_ORDER).toList();
        UserId successor = members.getFirst();
        ConversationId id = create(admin, Set.copyOf(members));
        List<UserId> leavers = List.of(admin, successor);
        List<GroupOpSignature> signed = leavers.stream()
                .map(leaver -> sign(leaver, id, GroupOpType.LEAVE, Set.of()))
                .toList();

        List<String> outcomes = Race.run(2, i -> {
            try {
                leave.leave(leavers.get(i), id, signed.get(i));
                return "parti";
            } catch (ConversationException.StaleGroupState e) {
                return "périmé";
            }
        });

        assertThat(outcomes).containsExactlyInAnyOrder("parti", "périmé");
        assertThat(activeRoles(id)).hasSize(2).containsOnlyOnce("ADMIN");
    }

    @Test
    @DisplayName("CNV-06, GRP-03, A06 : un membre retiré pendant qu'il attend le verrou n'ajoute personne")
    void cnv06MemberExcludedWhileWaitingToAddAddsNobody() throws Exception {
        UserId admin = user();
        UserId member = friendsOf(admin, 1).iterator().next();
        UserId newcomer = friendsOf(member, 1).iterator().next();
        ConversationId id = create(admin, Set.of(member));
        GroupOpSignature exclusionOp = sign(admin, id, GroupOpType.REMOVE, Set.of(member));
        GroupOpSignature additionOp = sign(member, id, GroupOpType.ADD, Set.of(newcomer));
        CountDownLatch locked = new CountDownLatch(1);
        CountDownLatch release = new CountDownLatch(1);

        CompletableFuture<Void> exclusion = CompletableFuture.runAsync(() -> transactions.executeWithoutResult(s -> {
            exclude.exclude(admin, id, member, exclusionOp);
            locked.countDown();
            LockWaits.awaitQuietly(release);
        }));
        assertThat(locked.await(10, TimeUnit.SECONDS)).isTrue();
        CompletableFuture<Void> addition =
                CompletableFuture.runAsync(() -> add.admit(member, id, Set.of(newcomer), additionOp));
        // Sans verrou, l'ajout n'attendrait pas : le test échoue ici.
        LockWaits.awaitWaiter(jdbc, "FOR UPDATE OF c");
        release.countDown();
        exclusion.get(10, TimeUnit.SECONDS);

        assertThatThrownBy(() -> addition.get(10, TimeUnit.SECONDS))
                .hasCauseInstanceOf(ConversationException.NotFound.class);
        assertThat(isActive(id, member)).isFalse();
        assertThat(isActive(id, newcomer)).isFalse();
    }
}

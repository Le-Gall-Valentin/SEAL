package fr.vlegall.seal.conversations.domain.model;

import static fr.vlegall.seal.support.ProtocolVectors.bytes;
import static fr.vlegall.seal.support.ProtocolVectors.u64;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.support.ProtocolVectors;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.IntStream;
import java.util.stream.Stream;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.DynamicTest;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestFactory;
import tools.jackson.databind.JsonNode;

/** GRP-03, GRP-10, GRP-11 : règles du journal de groupe (CDC 8.2, ADR 0039, ADR 0051). */
@DisplayName("GRP-10 : journal de groupe")
class GroupJournalTest {

    private static final ProtocolVectors VECTORS = ProtocolVectors.groupOps();
    private static final List<JsonNode> CHAIN = VECTORS.cases("chain").toList();
    private static final Instant AT = Instant.parse("2026-12-03T10:00:00Z");

    /** L'état après les {@code count} premières opérations des vecteurs. */
    private static GroupState after(int count) {
        GroupState state = GroupJournal.create(GroupOpTest.op(CHAIN.get(0).get("fields")));
        for (int i = 1; i < count; i++) {
            state = GroupJournal.apply(state, GroupOpTest.op(CHAIN.get(i).get("fields")));
        }
        return state;
    }

    @TestFactory
    @DisplayName(
            "GRP-12 : chaque état des vecteurs (membres et arrivées, administrateur, nom, seq, opHash) est retrouvé")
    Stream<DynamicTest> grp12StatesMatchTheVectors() {
        return IntStream.rangeClosed(1, CHAIN.size()).mapToObj(count -> {
            JsonNode vector = CHAIN.get(count - 1);
            return DynamicTest.dynamicTest(vector.get("name").asString(), () -> {
                GroupState state = after(count);
                JsonNode expected = vector.get("state");
                Map<UserId, Long> arrivals = new LinkedHashMap<>();
                expected.get("members")
                        .valueStream()
                        .forEach(member -> arrivals.put(
                                new UserId(UUID.fromString(member.get("userId").asString())),
                                u64(member, "arrivalSeq")));
                assertThat(state.arrivals()).isEqualTo(arrivals);
                assertThat(state.admin())
                        .contains(
                                new UserId(UUID.fromString(expected.get("admin").asString())));
                assertThat(state.name()).isEqualTo(expected.get("name").asString());
                assertThat(state.seq()).isEqualTo(u64(expected, "seq"));
                assertThat(state.opHash()).isEqualTo(bytes(expected, "opHash"));
            });
        });
    }

    @TestFactory
    @DisplayName("GRP-11 : une opération dont seq ou prevHash ne suit pas la dernière donne STALE_GROUP_STATE")
    Stream<DynamicTest> grp11BrokenChainIsStale() {
        return forgeries("chain")
                .map(forgery -> DynamicTest.dynamicTest(forgery.get("name").asString(), () -> {
                    int replaces = forgery.get("replaces").intValue();
                    assertThatThrownBy(() ->
                                    GroupJournal.apply(after(replaces - 1), GroupOpTest.op(forgery.get("fields"))))
                            .isInstanceOf(ConversationException.StaleGroupState.class);
                }));
    }

    @TestFactory
    @DisplayName("GRP-03 : une opération hors des droits est refusée, sans être prise pour un état périmé")
    Stream<DynamicTest> grp03RightsAreEnforced() {
        return forgeries("rights")
                .map(forgery -> DynamicTest.dynamicTest(forgery.get("name").asString(), () -> {
                    int replaces = forgery.get("replaces").intValue();
                    assertThatThrownBy(() ->
                                    GroupJournal.apply(after(replaces - 1), GroupOpTest.op(forgery.get("fields"))))
                            .isInstanceOf(ConversationException.class)
                            .isNotInstanceOf(ConversationException.StaleGroupState.class);
                }));
    }

    @Test
    @DisplayName("GRP-03 : seul l'administrateur retire ou renomme ; il ne se retire pas lui-même")
    void grp03OnlyTheAdminRemovesOrRenames() {
        GroupState two = after(2); // Alice administratrice ; Bob et Carol membres
        UserId alice = two.admin().orElseThrow();
        UserId bob = member(two, 1L, alice);
        assertThatThrownBy(() -> GroupJournal.apply(two, next(two, bob, GroupOpType.RENAME, List.of(), "Autre")))
                .isInstanceOf(ConversationException.Forbidden.class);
        assertThatThrownBy(() -> GroupJournal.apply(two, next(two, alice, GroupOpType.REMOVE, List.of(alice), "")))
                .isInstanceOf(ConversationException.Forbidden.class);
        assertThat(GroupJournal.apply(two, next(two, bob, GroupOpType.LEAVE, List.of(), ""))
                        .arrivals())
                .doesNotContainKey(bob);
    }

    @Test
    @DisplayName("GRP-03 : un non-membre ne part pas, et le retrait d'un non-membre donne NOT_A_MEMBER")
    void grp03NonMembersAreRefused() {
        GroupState two = after(2);
        UserId stranger = new UserId(UUID.randomUUID());
        assertThatThrownBy(() -> GroupJournal.apply(two, next(two, stranger, GroupOpType.LEAVE, List.of(), "")))
                .isInstanceOf(ConversationException.NotFound.class);
        assertThatThrownBy(() -> GroupJournal.apply(
                        two, next(two, two.admin().orElseThrow(), GroupOpType.REMOVE, List.of(stranger), "")))
                .isInstanceOf(ConversationException.NotAMember.class);
    }

    @Test
    @DisplayName("GRP-01 : 50 membres au plus ; au-delà, GROUP_FULL")
    void grp01FiftyMembersAtMost() {
        GroupState two = after(2); // trois membres
        List<UserId> newcomers = new ArrayList<>();
        for (int i = 0; i < 48; i++) {
            newcomers.add(new UserId(UUID.randomUUID()));
        }
        newcomers.sort(UserId.POSTGRES_ORDER);
        UserId alice = two.admin().orElseThrow();
        assertThatThrownBy(() -> GroupJournal.apply(two, next(two, alice, GroupOpType.ADD, newcomers, "")))
                .isInstanceOf(ConversationException.GroupFull.class);
        assertThat(GroupJournal.apply(two, next(two, alice, GroupOpType.ADD, newcomers.subList(0, 47), ""))
                        .arrivals())
                .hasSize(50);
    }

    @Test
    @DisplayName("GRP-03 : CREATE dont le créateur n'est pas membre est refusé")
    void grp03CreatorIsAMember() {
        UserId creator = new UserId(UUID.randomUUID());
        List<UserId> others = Stream.of(new UserId(UUID.randomUUID()), new UserId(UUID.randomUUID()))
                .sorted(UserId.POSTGRES_ORDER)
                .toList();
        GroupOp create = new GroupOp(
                new ConversationId(UUID.randomUUID()),
                1,
                new byte[32],
                creator,
                new byte[16],
                GroupOpType.CREATE,
                others,
                "Groupe",
                AT);
        assertThatThrownBy(() -> GroupJournal.create(create)).isInstanceOf(ConversationException.InvalidOp.class);
    }

    /** L'opération suivante de {@code state}, bien chaînée. */
    private static GroupOp next(GroupState state, UserId actor, GroupOpType type, List<UserId> targets, String name) {
        return new GroupOp(
                state.conversationId(), state.seq() + 1, state.opHash(), actor, new byte[16], type, targets, name, AT);
    }

    private static UserId member(GroupState state, long arrival, UserId other) {
        return state.arrivals().entrySet().stream()
                .filter(entry -> entry.getValue() == arrival && !entry.getKey().equals(other))
                .map(Map.Entry::getKey)
                .findFirst()
                .orElseThrow();
    }

    private static Stream<JsonNode> forgeries(String reason) {
        List<JsonNode> matching = VECTORS.cases("forgeries")
                .filter(forgery -> reason.equals(forgery.get("rejectedBy").asString()))
                .toList();
        assertThat(matching).isNotEmpty();
        return matching.stream();
    }
}

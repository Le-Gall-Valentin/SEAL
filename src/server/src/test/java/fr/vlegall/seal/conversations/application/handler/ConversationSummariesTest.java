package fr.vlegall.seal.conversations.application.handler;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.assertj.core.api.Assertions.tuple;

import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.conversations.domain.model.Activity;
import fr.vlegall.seal.conversations.domain.model.Conversation;
import fr.vlegall.seal.conversations.domain.model.ConversationException;
import fr.vlegall.seal.conversations.domain.model.ConversationId;
import fr.vlegall.seal.conversations.domain.model.ConversationSummary;
import fr.vlegall.seal.conversations.domain.model.GroupName;
import fr.vlegall.seal.conversations.domain.model.MemberSummary;
import fr.vlegall.seal.conversations.domain.model.ReadState;
import fr.vlegall.seal.conversations.domain.model.Role;
import fr.vlegall.seal.conversations.domain.port.out.ConversationActivityPort;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.OptionalLong;
import java.util.Set;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

@DisplayName("CNV-04, ADR 0039 (point 6) : activité de chaque conversation dans la vue")
class ConversationSummariesTest {

    private final InMemoryConversations store = new InMemoryConversations();
    private final GroupActions groups = new GroupActions(store);
    private final UserId me = store.person("moi");
    private final UserId friend = store.person("ami");

    ConversationSummariesTest() {
        store.befriend(me, friend);
    }

    @Test
    @DisplayName("CNV-04 : non-lus et dernier senderSeq du port arrivent dans la vue ; sans activité, 0 et rien")
    void cnv04ActivityOfThePortReachesTheView() {
        ConversationId busy = groups.create(me, "Ski", Set.of(friend)).id();
        ConversationId quiet = groups.create(me, "Raquette", Set.of(friend)).id();
        List<UserId> askedFor = new ArrayList<>();
        ConversationActivityPort activity = (member, conversations) -> {
            askedFor.add(member);
            return Map.of(busy, new Activity(3, OptionalLong.of(7), Optional.empty()));
        };
        ConversationSummaries summaries =
                new ConversationSummaries(store.directory(), activity, store.repository(), store.journalRepository());

        List<ConversationSummary> listed = summaries.listed(me, List.of(store.byId.get(busy), store.byId.get(quiet)));

        assertThat(listed)
                .extracting(ConversationSummary::activity)
                .containsExactly(new Activity(3, OptionalLong.of(7), Optional.empty()), Activity.NONE);
        assertThat(summaries.of(me, store.byId.get(busy)).activity())
                .isEqualTo(new Activity(3, OptionalLong.of(7), Optional.empty()));
        assertThat(askedFor).containsOnly(me);
    }

    @Test
    @DisplayName(
            "CNV-07, ADR 0056 (décision 22) : un ancien membre voit le groupe tel qu'à son départ : nom, membres et"
                    + " administrateur du journal, lastServerSeq plafonné, left vrai ; sans journal, rien")
    void cnv07FormerMemberSeesTheGroupAsAtDeparture() {
        UserId third = store.person("tiers");
        UserId late = store.person("tardif");
        store.befriend(me, third);
        store.befriend(me, late);
        ConversationId group = groups.create(me, "Ski", Set.of(friend, third)).id();
        store.repository().allocateServerSeq(group);
        store.repository().allocateServerSeq(group);
        groups.leave(friend, group);
        groups.rename(me, group, "Après");
        groups.admit(me, group, Set.of(late));
        store.repository().allocateServerSeq(group);
        List<Map<ConversationId, ReadState>> asked = new ArrayList<>();
        ConversationActivityPort activity = (member, windows) -> {
            asked.add(windows);
            return Map.of();
        };
        ConversationSummaries summaries =
                new ConversationSummaries(store.directory(), activity, store.repository(), store.journalRepository());

        ConversationSummary seen = summaries.of(friend, store.byId.get(group));

        assertThat(seen.left()).isTrue();
        assertThat(seen.name()).map(GroupName::value).contains("Ski");
        assertThat(seen.lastServerSeq()).isEqualTo(2);
        assertThat(seen.members())
                .extracting(member -> member.profile().user(), MemberSummary::role)
                .containsExactlyInAnyOrder(tuple(me, Role.ADMIN), tuple(third, Role.MEMBER));
        assertThat(asked.getFirst().get(group).ceilingSeq()).isEqualTo(2);
        ConversationSummary mine = summaries.of(me, store.byId.get(group));
        assertThat(mine.left()).isFalse();
        assertThat(mine.name()).map(GroupName::value).contains("Après");
        assertThat(asked.getLast().get(group).ceilingSeq()).isEqualTo(Long.MAX_VALUE);

        store.dropJournal(group);
        assertThat(summaries.listed(friend, List.of(store.byId.get(group)))).isEmpty();
    }

    @Test
    @DisplayName("CNV-07, ADR 0056 (décision 22) : périodes vues par un ancien membre, rien d'après son départ")
    void cnv07FormerMemberSeesPeriodsUpToDeparture() {
        UserId third = store.person("tiers");
        UserId late = store.person("tardif");
        store.befriend(me, third);
        store.befriend(me, late);
        ConversationId group = groups.create(me, "Ski", Set.of(friend, third)).id();
        store.repository().allocateServerSeq(group);
        // Au même serverSeq 1 : le tiers part après le lecteur, le tardif arrive après lui.
        groups.leave(friend, group);
        groups.leave(third, group);
        groups.admit(me, group, Set.of(late));

        ConversationSummary seen = summaries().of(friend, store.byId.get(group));

        assertThat(seen.memberships())
                .extracting(
                        m -> m.period().user(),
                        m -> m.period().joinedSeq(),
                        m -> m.period().leftSeq())
                .containsExactlyInAnyOrder(
                        tuple(me, 0L, OptionalLong.empty()),
                        tuple(friend, 0L, OptionalLong.of(1)),
                        tuple(third, 0L, OptionalLong.empty()));
    }

    @Test
    @DisplayName("CNV-07, ADR 0056 (décision 22) : la table dit parti, le journal dit membre ; rien n'est servi (échec"
            + " fermé)")
    void cnv07TableAndJournalDisagreeServesNothing() {
        ConversationId group = groups.create(me, "Ski", Set.of(friend)).id();
        Conversation before = store.byId.get(group);
        // Comme un serveur compromis : un départ en base, sans opération signée.
        store.repository().save(before, before.depart(friend, Optional.empty()), InMemoryConversations.NOW);

        assertThat(summaries().listed(friend, List.of(store.byId.get(group)))).isEmpty();
        assertThatThrownBy(() -> summaries().of(friend, store.byId.get(group)))
                .isInstanceOf(ConversationException.NotFound.class);
    }

    private ConversationSummaries summaries() {
        return new ConversationSummaries(
                store.directory(), (member, windows) -> Map.of(), store.repository(), store.journalRepository());
    }
}

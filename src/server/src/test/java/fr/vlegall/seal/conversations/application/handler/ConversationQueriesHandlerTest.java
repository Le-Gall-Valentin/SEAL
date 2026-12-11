package fr.vlegall.seal.conversations.application.handler;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.tuple;

import fr.vlegall.seal.common.Page;
import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.conversations.domain.model.ConversationId;
import fr.vlegall.seal.conversations.domain.model.ConversationSummary;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

@DisplayName("CNV-04, CNV-06, API-02 : liste, détail et groupe commun")
class ConversationQueriesHandlerTest {

    private final InMemoryConversations store = new InMemoryConversations();
    private final GroupActions groups = new GroupActions(store);
    private final OpenDirectConversationHandler direct = new OpenDirectConversationHandler(
            store.repository(), store.activeFriends(), store.summaries(), store.notifications(), store.clock);
    private final ListConversationsHandler list = new ListConversationsHandler(store.repository(), store.summaries());
    private final ConversationMembershipHandler membership =
            new ConversationMembershipHandler(store.repository(), store.journalRepository());

    private final UserId me = store.person("moi");
    private final UserId friend = store.person("ami");
    private final UserId other = store.person("autre");

    @Test
    @DisplayName(
            "ADR 0052 (décision 1), ADR 0053 (décision 6) : le certificat qui signe une opération lisible du journal"
                    + " compte, même parti avant l'arrivée du lecteur ; pas une opération postérieure au départ du lecteur, ni"
                    + " pour un tiers, ni un autre certificat")
    void adr0052ReaderOfTheJournalReadsItsActors() {
        UserId newcomer = store.person("arrivant");
        UserId stranger = store.person("tiers");
        store.befriend(friend, newcomer);
        ConversationId group = groups.create(me, "Ski", Set.of(friend, other)).id();
        groups.leave(other, group);
        groups.leave(me, group);
        groups.admit(friend, group, Set.of(newcomer));

        byte[] mine = store.serialOf(me);
        assertThat(membership.readsActorCertificate(newcomer, me, mine)).isTrue();
        assertThat(membership.readsActorCertificate(other, me, mine)).isTrue();
        assertThat(membership.readsActorCertificate(other, friend, store.serialOf(friend)))
                .isFalse();
        assertThat(membership.readsActorCertificate(stranger, me, mine)).isFalse();
        // ADR 0053 (décision 6) : un autre certificat de l'acteur, qui ne signe aucune opération, ne compte pas.
        assertThat(membership.readsActorCertificate(newcomer, me, new byte[16])).isFalse();
    }

    ConversationQueriesHandlerTest() {
        store.befriend(me, friend);
        store.befriend(me, other);
    }

    @Test
    @DisplayName("CNV-04, CNV-07 : liste paginée, groupe quitté compris et marqué left ; activité vide sans message")
    void cnv04ListPaginatesMembershipsWithEmptyActivity() {
        ConversationId first = groups.create(me, "Un", Set.of(friend)).id();
        ConversationId left = groups.create(me, "Deux", Set.of(friend)).id();
        ConversationId third = groups.create(me, "Trois", Set.of(friend)).id();
        groups.leave(me, left);

        Page<ConversationSummary> page = list.list(me, Optional.empty(), 1);
        Page<ConversationSummary> second = list.list(me, page.next().map(ConversationId::new), 1);
        Page<ConversationSummary> next = list.list(me, second.next().map(ConversationId::new), 1);

        assertThat(page.items()).extracting(ConversationSummary::id).containsExactly(first);
        assertThat(second.items())
                .extracting(ConversationSummary::id, ConversationSummary::left)
                .containsExactly(tuple(left, true));
        assertThat(next.items())
                .extracting(ConversationSummary::id, ConversationSummary::left)
                .containsExactly(tuple(third, false));
        assertThat(next.next()).isEmpty();
        assertThat(page.items()).singleElement().satisfies(c -> {
            assertThat(c.lastServerSeq()).isZero();
            assertThat(c.activity().unreadCount()).isZero();
            assertThat(c.activity().lastSenderSeq()).isEmpty();
        });
    }

    @Test
    @DisplayName("CNV-04, ADR 0039 (point 6) : directe d'un compte inactif omise ; membre inactif absent des membres")
    void cnv04InactiveAccountsAreLeftOut() {
        direct.open(me, friend);
        ConversationId group = groups.create(me, "Ski", Set.of(friend, other)).id();
        store.deactivate(friend);

        Page<ConversationSummary> page = list.list(me, Optional.empty(), 50);

        assertThat(page.items()).extracting(ConversationSummary::id).containsExactly(group);
        assertThat(page.items().getFirst().members())
                .extracting(m -> m.profile().user())
                .containsExactlyInAnyOrder(me, other);
    }

    @Test
    @DisplayName(
            "API-02, ADR 0039 (point 7) : deux membres actifs partagent un groupe ; ni un ancien membre ni une directe ne comptent")
    void api02ActiveMembersShareAGroup() {
        direct.open(me, friend);
        assertThat(membership.shareGroup(me, friend)).isFalse();
        ConversationId group = groups.create(me, "Ski", Set.of(friend)).id();

        assertThat(membership.shareGroup(me, friend)).isTrue();
        assertThat(membership.shareGroup(me, other)).isFalse();
        groups.leave(friend, group);
        assertThat(membership.shareGroup(me, friend)).isFalse();
    }

    @Test
    @DisplayName(
            "CNV-07, ADR 0056 (décision 24) : membre actif d'une conversation ; ni un ancien membre, ni un étranger,"
                    + " ni une conversation inconnue")
    void cnv07ActiveMemberOfAConversation() {
        ConversationId group = groups.create(me, "Ski", Set.of(friend)).id();

        assertThat(membership.activeMember(friend, group.value())).isTrue();
        assertThat(membership.activeMember(other, group.value())).isFalse();
        assertThat(membership.activeMember(me, UUID.randomUUID())).isFalse();
        groups.leave(friend, group);
        assertThat(membership.activeMember(friend, group.value())).isFalse();
        assertThat(membership.activeMember(me, group.value())).isTrue();
    }
}

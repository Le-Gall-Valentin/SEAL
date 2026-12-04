package fr.vlegall.seal.conversations.application.handler;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.conversations.domain.model.ConversationException;
import fr.vlegall.seal.conversations.domain.model.ConversationId;
import fr.vlegall.seal.conversations.domain.model.ConversationSummary;
import fr.vlegall.seal.conversations.domain.model.GroupName;
import fr.vlegall.seal.conversations.domain.model.GroupOpType;
import fr.vlegall.seal.conversations.domain.model.Role;
import java.util.LinkedHashSet;
import java.util.Set;
import java.util.stream.IntStream;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

@DisplayName("GRP-01, GRP-03, GRP-04, CNV-06 : ajouter, retirer, partir, renommer")
class GroupMembershipHandlersTest {

    private final InMemoryConversations store = new InMemoryConversations();
    private final GroupActions groups = new GroupActions(store);
    private final OpenDirectConversationHandler direct = new OpenDirectConversationHandler(
            store.repository(), store.activeFriends(), store.summaries(), store.notifications(), store.clock);
    private final GetConversationHandler get = new GetConversationHandler(store.repository(), store.summaries());

    private final UserId admin = store.person("admin");
    private final UserId member = store.person("membre");
    private final UserId membersFriend = store.person("ami.du.membre");
    private final UserId adminsFriend = store.person("ami.de.admin");
    private final UserId stranger = store.person("inconnu");
    private final ConversationId group;

    GroupMembershipHandlersTest() {
        store.befriend(admin, member);
        store.befriend(member, membersFriend);
        store.befriend(admin, adminsFriend);
        group = groups.create(admin, "Ski", Set.of(member)).id();
    }

    @Test
    @DisplayName("GRP-10, ADR 0051 (décision 5) : un ajout est annoncé par group.op à l'arrivant et aux membres")
    void grp10AdditionIsAnnouncedToNewcomerAndMembers() {
        store.announced.clear();

        groups.admit(member, group, Set.of(membersFriend));

        assertThat(store.announced).singleElement().satisfies(announced -> {
            assertThat(announced.audience()).containsExactlyInAnyOrder(admin, member, membersFriend);
            assertThat(announced.op().op().type()).isEqualTo(GroupOpType.ADD);
        });
        assertThat(store.notified).isEmpty();
    }

    @Test
    @DisplayName("GRP-10 : un retrait et un départ sont annoncés aux membres restants et à celui qui part")
    void grp10ExclusionAndDepartureAreAnnouncedToFormerMembersToo() {
        groups.admit(admin, group, Set.of(adminsFriend));
        store.announced.clear();

        groups.exclude(admin, group, adminsFriend);
        groups.leave(member, group);

        assertThat(store.announced)
                .extracting(InMemoryConversations.Announced::audience)
                .containsExactly(Set.of(admin, member, adminsFriend), Set.of(admin, member));
    }

    @Test
    @DisplayName("GRP-10 : un renommage est annoncé aux membres ; un refus, à personne, et rien n'est journalisé")
    void grp10RenameIsAnnouncedToMembers() {
        store.announced.clear();

        assertThatThrownBy(() -> groups.rename(member, group, "Autre"))
                .isInstanceOf(ConversationException.Forbidden.class);
        assertThat(store.journal(group)).hasSize(1);
        groups.rename(admin, group, "Autre");

        assertThat(store.announced)
                .extracting(InMemoryConversations.Announced::audience)
                .containsExactly(Set.of(admin, member));
        assertThat(store.journal(group)).hasSize(2);
    }

    @Test
    @DisplayName("GRP-03, GRP-04 : un membre ajoute ses propres amis, qui n'ont pas à être amis des autres")
    void grp03MemberAddsOwnFriends() {
        ConversationSummary after = groups.admit(member, group, Set.of(membersFriend));

        assertThat(after.members()).extracting(m -> m.profile().user()).contains(membersFriend);
    }

    @Test
    @DisplayName("GRP-10, ADR 0051 : un membre déjà actif parmi les arrivants est refusé, sans écriture ;"
            + " l'opération signée ne s'amende pas")
    void grp10ActiveMemberAmongNewcomersIsRefused() {
        groups.admit(member, group, Set.of(membersFriend));

        assertThatThrownBy(() -> groups.admit(admin, group, Set.of(member, adminsFriend)))
                .isInstanceOf(ConversationException.InvalidOp.class);
        assertThat(get.get(admin, group).members()).hasSize(3);
        assertThat(store.journal(group)).hasSize(2);
    }

    @Test
    @DisplayName(
            "FRD-21, ADR 0039 (point 2) : un ajout mêlant un ami et un non-ami est refusé en entier, sans écriture")
    void frd21MixedAdditionIsRefusedWhole() {
        assertThatThrownBy(() -> groups.admit(member, group, Set.of(membersFriend, adminsFriend)))
                .isInstanceOf(ConversationException.NotFriends.class);
        assertThat(store.byId.get(group).isActiveMember(membersFriend)).isFalse();
        assertThat(store.byId.get(group).activeMembers()).hasSize(2);
    }

    @Test
    @DisplayName("FRD-21, ADR 0051 (décision 4) : s'ajouter soi-même donne NOT_FRIENDS, sans écriture")
    void frd21AddingOneselfIsNotFriends() {
        assertThatThrownBy(() -> groups.admit(admin, group, Set.of(admin)))
                .isInstanceOf(ConversationException.NotFriends.class);
        assertThat(get.get(admin, group).members()).hasSize(2);
        assertThat(store.journal(group)).hasSize(1);
    }

    @Test
    @DisplayName("FRD-21, GRP-03 : un arrivant doit être ami de celui qui l'ajoute")
    void frd21NewcomerMustBeAFriendOfTheCaller() {
        assertThatThrownBy(() -> groups.admit(member, group, Set.of(adminsFriend)))
                .isInstanceOf(ConversationException.NotFriends.class);
        assertThat(get.get(admin, group).members()).hasSize(2);
    }

    @Test
    @DisplayName("FRD-21, ADR 0039 (point 2) : un ami au compte inactif n'est pas ajouté")
    void frd21InactiveFriendIsNotAdmitted() {
        store.deactivate(adminsFriend);

        assertThatThrownBy(() -> groups.admit(admin, group, Set.of(adminsFriend)))
                .isInstanceOf(ConversationException.NotFriends.class);
        assertThat(store.byId.get(group).activeMembers()).hasSize(2);
    }

    @Test
    @DisplayName("GRP-01 : au-delà de 50 membres actifs, GROUP_FULL")
    void grp01GroupFullBeyondFiftyMembers() {
        Set<UserId> friends = new LinkedHashSet<>();
        IntStream.range(0, 50).forEach(i -> {
            UserId user = store.person("ami." + i);
            store.befriend(admin, user);
            friends.add(user);
        });
        Set<UserId> first = new LinkedHashSet<>(friends.stream().limit(48).toList());
        groups.admit(admin, group, first);

        assertThatThrownBy(() -> groups.admit(
                        admin,
                        group,
                        Set.of(
                                friends.stream().skip(48).findFirst().orElseThrow(),
                                friends.stream().skip(49).findFirst().orElseThrow())))
                .isInstanceOf(ConversationException.GroupFull.class);
        assertThat(get.get(admin, group).members()).hasSize(50);
    }

    @Test
    @DisplayName("GRP-03 : seul l'administrateur retire et renomme ; à son départ, un successeur est désigné")
    void grp03AdminRightsAndSuccession() {
        groups.admit(member, group, Set.of(membersFriend));

        assertThatThrownBy(() -> groups.exclude(member, group, membersFriend))
                .isInstanceOf(ConversationException.Forbidden.class);
        assertThatThrownBy(() -> groups.rename(member, group, "Autre"))
                .isInstanceOf(ConversationException.Forbidden.class);
        assertThatThrownBy(() -> groups.exclude(admin, group, stranger))
                .isInstanceOf(ConversationException.NotAMember.class);
        assertThat(groups.rename(admin, group, "Autre").name()).contains(GroupName.parse("Autre"));
        groups.exclude(admin, group, membersFriend);
        groups.leave(admin, group);

        ConversationSummary after = get.get(member, group);
        assertThat(after.members()).singleElement().satisfies(m -> {
            assertThat(m.profile().user()).isEqualTo(member);
            assertThat(m.role()).isEqualTo(Role.ADMIN);
        });
    }

    @Test
    @DisplayName("CNV-06 : un non-membre reçoit NOT_FOUND pour toute action")
    void cnv06NonMemberGetsNotFound() {
        assertThatThrownBy(() -> groups.admit(stranger, group, Set.of(member)))
                .isInstanceOf(ConversationException.NotFound.class);
        assertThatThrownBy(() -> groups.exclude(stranger, group, member))
                .isInstanceOf(ConversationException.NotFound.class);
        assertThatThrownBy(() -> groups.leave(stranger, group)).isInstanceOf(ConversationException.NotFound.class);
        assertThatThrownBy(() -> groups.rename(stranger, group, "Autre"))
                .isInstanceOf(ConversationException.NotFound.class);
        assertThatThrownBy(() -> get.get(stranger, group)).isInstanceOf(ConversationException.NotFound.class);
    }

    @Test
    @DisplayName("GRP-01, ADR 0039 (point 3) : une directe refuse ajout, retrait, départ et renommage")
    void grp01DirectRefusesGroupActions() {
        ConversationId pair = direct.open(admin, member).conversation().id();

        assertThatThrownBy(() -> groups.admit(admin, pair, Set.of(adminsFriend)))
                .isInstanceOf(ConversationException.Forbidden.class);
        assertThatThrownBy(() -> groups.exclude(admin, pair, member))
                .isInstanceOf(ConversationException.Forbidden.class);
        assertThatThrownBy(() -> groups.leave(admin, pair)).isInstanceOf(ConversationException.Forbidden.class);
        assertThatThrownBy(() -> groups.rename(admin, pair, "Autre"))
                .isInstanceOf(ConversationException.Forbidden.class);
    }
}

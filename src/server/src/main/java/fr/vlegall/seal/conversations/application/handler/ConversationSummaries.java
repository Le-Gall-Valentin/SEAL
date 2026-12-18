package fr.vlegall.seal.conversations.application.handler;

import fr.vlegall.seal.common.ApplicationService;
import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.conversations.domain.model.Activity;
import fr.vlegall.seal.conversations.domain.model.Conversation;
import fr.vlegall.seal.conversations.domain.model.ConversationException;
import fr.vlegall.seal.conversations.domain.model.ConversationId;
import fr.vlegall.seal.conversations.domain.model.ConversationSummary;
import fr.vlegall.seal.conversations.domain.model.ConversationType;
import fr.vlegall.seal.conversations.domain.model.GroupJournal;
import fr.vlegall.seal.conversations.domain.model.GroupName;
import fr.vlegall.seal.conversations.domain.model.MemberProfile;
import fr.vlegall.seal.conversations.domain.model.MemberSummary;
import fr.vlegall.seal.conversations.domain.model.MembershipPeriod;
import fr.vlegall.seal.conversations.domain.model.ReadState;
import fr.vlegall.seal.conversations.domain.model.Role;
import fr.vlegall.seal.conversations.domain.model.SeenMembership;
import fr.vlegall.seal.conversations.domain.model.SignedGroupOp;
import fr.vlegall.seal.conversations.domain.port.out.ConversationActivityPort;
import fr.vlegall.seal.conversations.domain.port.out.ConversationRepository;
import fr.vlegall.seal.conversations.domain.port.out.GroupOpRepository;
import fr.vlegall.seal.conversations.domain.port.out.MemberDirectoryPort;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.OptionalLong;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.jspecify.annotations.Nullable;

/**
 * CNV-04, ADR 0039 (point 6) : vue d'une conversation pour un membre : profils des membres actifs aux comptes actifs,
 * lus en une fois, et activité. CNV-07, ADR 0056 (décision 22) : un ancien membre voit le groupe tel qu'à son départ,
 * déduit du journal signé. Partagé par les handlers ; appelé dans leur transaction.
 */
@ApplicationService
public class ConversationSummaries {

    private final MemberDirectoryPort directory;
    private final ConversationActivityPort activity;
    private final ConversationRepository conversations;
    private final GroupOpRepository journal;

    public ConversationSummaries(
            MemberDirectoryPort directory,
            ConversationActivityPort activity,
            ConversationRepository conversations,
            GroupOpRepository journal) {
        this.directory = directory;
        this.activity = activity;
        this.conversations = conversations;
        this.journal = journal;
    }

    /** Un membre affiché, avant la lecture de son profil. */
    private record Seat(UserId user, Role role) {}

    /** Ce que le lecteur voit d'une conversation : l'état actuel, ou celui de son départ. */
    private record View(
            Conversation conversation, Optional<GroupName> name, List<Seat> seats, long lastServerSeq, boolean left) {}

    /** Détail : la conversation telle que {@code viewer} la voit ; NotFound si son journal ne dit pas son départ. */
    ConversationSummary of(UserId viewer, Conversation conversation) {
        return summaries(viewer, List.of(conversation), false).stream()
                .findFirst()
                .orElseThrow(ConversationException.NotFound::new);
    }

    /**
     * Liste : une directe dont l'autre compte n'est pas actif est omise, sauf s'il est supprimé : elle reste lisible,
     * intitulée « Compte supprimé » (ACC-07, ADR 0061 décision 8).
     */
    List<ConversationSummary> listed(UserId viewer, List<Conversation> conversations) {
        return summaries(viewer, conversations, true);
    }

    private List<ConversationSummary> summaries(UserId viewer, List<Conversation> conversations, boolean listing) {
        List<ConversationId> ids = conversations.stream().map(Conversation::id).toList();
        // CNV-04, ADR 0046 : activité vue depuis l'arrivée et le pointeur du lecteur, jusqu'à son départ (CNV-07).
        Map<ConversationId, ReadState> states = this.conversations.readStates(viewer, ids);
        // ADR 0056 (décision 30) : les journaux des groupes quittés de la page, en une lecture bornée au départ.
        Map<ConversationId, List<SignedGroupOp>> chains = journal.chainsUpToDeparture(
                viewer,
                states.entrySet().stream()
                        .filter(entry -> entry.getValue().left())
                        .map(Map.Entry::getKey)
                        .toList());
        List<View> views = conversations.stream()
                .map(c -> view(viewer, c, states.get(c.id()), chains.getOrDefault(c.id(), List.of())))
                .flatMap(Optional::stream)
                .toList();
        List<UserId> users = views.stream()
                .flatMap(v -> v.seats().stream().map(Seat::user))
                .distinct()
                .toList();
        Map<UserId, MemberProfile> profiles = new HashMap<>(directory.activeProfiles(users).stream()
                .collect(Collectors.toMap(MemberProfile::user, Function.identity())));
        // ACC-07, ADR 0055 (décision 9) : un compte supprimé reste membre de ses directes, sans identifiant ni nom.
        directory.closedAmong(users).forEach(user -> profiles.putIfAbsent(user, MemberProfile.deleted(user)));
        Map<ConversationId, Activity> activities = activity.activityOf(viewer, states);
        Map<ConversationId, List<MembershipPeriod>> periods = this.conversations.periods(ids);
        // ADR 0055 (décision 14) : un ancien membre supprimé est signalé dans sa période d'appartenance.
        Set<UserId> closed = directory.closedAmong(periods.values().stream()
                .flatMap(List::stream)
                .map(MembershipPeriod::user)
                .distinct()
                .toList());
        return views.stream()
                .filter(v -> !listing
                        || v.conversation().type() != ConversationType.DIRECT
                        || counterpartListed(viewer, v, profiles))
                // ADR 0061 (décision 8) : une directe dont l'autre compte est supprimé reste listée, en lecture seule.
                .map(v -> new ConversationSummary(
                        v.conversation().id(),
                        v.conversation().type(),
                        v.name(),
                        v.seats().stream()
                                .filter(seat -> profiles.containsKey(seat.user()))
                                .map(seat -> new MemberSummary(profiles.get(seat.user()), seat.role()))
                                .toList(),
                        v.conversation().createdAt(),
                        v.lastServerSeq(),
                        activities.getOrDefault(v.conversation().id(), Activity.NONE),
                        seenBy(
                                viewer,
                                states.get(v.conversation().id()),
                                v,
                                periods.getOrDefault(v.conversation().id(), List.of()),
                                closed),
                        v.left()))
                .toList();
    }

    /**
     * CNV-07, ADR 0056 (décision 22) : l'état actuel pour un membre actif ; pour un ancien membre, le groupe que le
     * journal signé déduit à son départ ({@link GroupJournal#readableUpTo}). Un journal qui ne dit pas ce départ ne
     * sert rien (échec fermé).
     */
    private Optional<View> view(
            UserId viewer, Conversation conversation, @Nullable ReadState state, List<SignedGroupOp> chain) {
        if (state == null || !state.left()) {
            return Optional.of(new View(
                    conversation,
                    conversation.name(),
                    conversation.activeMembers().stream()
                            .map(member -> new Seat(member.user(), member.role()))
                            .toList(),
                    conversation.lastServerSeq(),
                    false));
        }
        return GroupJournal.atDeparture(
                        viewer, chain.stream().map(SignedGroupOp::op).toList())
                .map(atDeparture -> new View(
                        conversation,
                        Optional.of(new GroupName(atDeparture.name())),
                        atDeparture.arrivals().keySet().stream()
                                .map(user -> new Seat(
                                        user,
                                        atDeparture.admin().filter(user::equals).isPresent()
                                                ? Role.ADMIN
                                                : Role.MEMBER))
                                .toList(),
                        state.ceilingSeq(),
                        true));
    }

    private static boolean counterpartListed(UserId viewer, View direct, Map<UserId, MemberProfile> profiles) {
        return direct.seats().stream()
                .map(Seat::user)
                .filter(user -> !user.equals(viewer))
                .allMatch(profiles::containsKey);
    }

    /**
     * ADR 0046 (point 7), API-01 : les seules périodes qui recoupent ce que le lecteur voit, les messages postérieurs à
     * son arrivée : ouvertes, ou closes après elle. Un membre parti avant lui reste inconnu. CNV-07, ADR 0056 (décision
     * 22) : pour un ancien membre, rien d'après son départ : une période ouverte après est omise, une période close
     * après est servie ouverte.
     */
    private static List<SeenMembership> seenBy(
            UserId viewer, @Nullable ReadState state, View view, List<MembershipPeriod> periods, Set<UserId> closed) {
        if (state == null) {
            return List.of();
        }
        long ceiling = state.ceilingSeq();
        Set<UserId> atDeparture = view.seats().stream().map(Seat::user).collect(Collectors.toSet());
        return periods.stream()
                .filter(period -> period.leftSeq().isEmpty() || period.leftSeq().getAsLong() > state.joinedSeq())
                // Une période ouverte au numéro même du départ est d'avant lui si le journal la compte à son départ.
                .filter(period -> !view.left()
                        || period.joinedSeq() < ceiling
                        || period.joinedSeq() == ceiling
                                && (period.user().equals(viewer) || atDeparture.contains(period.user())))
                .map(period -> asSeenAtDeparture(viewer, period, view, ceiling, atDeparture))
                .map(period -> new SeenMembership(period, closed.contains(period.user())))
                .toList();
    }

    /**
     * Rien d'après le départ du lecteur : une période close après lui est servie ouverte ; au numéro même de son départ,
     * celle d'un membre que le journal compte encore à ce départ l'est aussi (parti après lui, sans message entre les
     * deux). À l'inverse, une période ouverte d'un membre absent du groupe à son départ (parti avant lui puis revenu
     * après, au même numéro : la même période rouverte) est servie close à ce numéro.
     */
    private static MembershipPeriod asSeenAtDeparture(
            UserId viewer, MembershipPeriod period, View view, long ceiling, Set<UserId> atDeparture) {
        boolean other = view.left() && !period.user().equals(viewer);
        if (period.leftSeq().isEmpty()) {
            return other && !atDeparture.contains(period.user())
                    ? new MembershipPeriod(period.user(), period.joinedSeq(), OptionalLong.of(ceiling))
                    : period;
        }
        long left = period.leftSeq().getAsLong();
        return left > ceiling || other && left == ceiling && atDeparture.contains(period.user())
                ? new MembershipPeriod(period.user(), period.joinedSeq(), OptionalLong.empty())
                : period;
    }
}

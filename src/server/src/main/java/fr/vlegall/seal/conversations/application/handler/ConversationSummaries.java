package fr.vlegall.seal.conversations.application.handler;

import fr.vlegall.seal.common.ApplicationService;
import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.conversations.domain.model.Activity;
import fr.vlegall.seal.conversations.domain.model.Conversation;
import fr.vlegall.seal.conversations.domain.model.ConversationId;
import fr.vlegall.seal.conversations.domain.model.ConversationSummary;
import fr.vlegall.seal.conversations.domain.model.ConversationType;
import fr.vlegall.seal.conversations.domain.model.Member;
import fr.vlegall.seal.conversations.domain.model.MemberProfile;
import fr.vlegall.seal.conversations.domain.model.MemberSummary;
import fr.vlegall.seal.conversations.domain.model.MembershipPeriod;
import fr.vlegall.seal.conversations.domain.model.ReadState;
import fr.vlegall.seal.conversations.domain.model.SeenMembership;
import fr.vlegall.seal.conversations.domain.port.out.ConversationActivityPort;
import fr.vlegall.seal.conversations.domain.port.out.ConversationRepository;
import fr.vlegall.seal.conversations.domain.port.out.MemberDirectoryPort;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.jspecify.annotations.Nullable;

/**
 * CNV-04, ADR 0039 (point 6) : vue d'une conversation pour un membre : profils des membres actifs aux comptes actifs,
 * lus en une fois, et activité. Partagé par les handlers ; appelé dans leur transaction.
 */
@ApplicationService
public class ConversationSummaries {

    private final MemberDirectoryPort directory;
    private final ConversationActivityPort activity;
    private final ConversationRepository conversations;

    public ConversationSummaries(
            MemberDirectoryPort directory, ConversationActivityPort activity, ConversationRepository conversations) {
        this.directory = directory;
        this.activity = activity;
        this.conversations = conversations;
    }

    /** Détail : la conversation telle que {@code viewer} la voit. */
    ConversationSummary of(UserId viewer, Conversation conversation) {
        return summaries(viewer, List.of(conversation), false).getFirst();
    }

    /** Liste : une directe dont l'autre compte n'est plus actif est omise. */
    List<ConversationSummary> listed(UserId viewer, List<Conversation> conversations) {
        return summaries(viewer, conversations, true);
    }

    private List<ConversationSummary> summaries(UserId viewer, List<Conversation> conversations, boolean listing) {
        List<UserId> users = conversations.stream()
                .flatMap(c -> c.activeMembers().stream().map(Member::user))
                .distinct()
                .toList();
        Map<UserId, MemberProfile> profiles = new HashMap<>(directory.activeProfiles(users).stream()
                .collect(Collectors.toMap(MemberProfile::user, Function.identity())));
        // ACC-07, ADR 0055 (décision 9) : un compte supprimé reste membre de ses directes, sans identifiant ni nom.
        directory.closedAmong(users).forEach(user -> profiles.putIfAbsent(user, MemberProfile.deleted(user)));
        List<ConversationId> ids = conversations.stream().map(Conversation::id).toList();
        // CNV-04, ADR 0046 : activité vue depuis l'arrivée et le pointeur du lecteur ; périodes d'appartenance.
        Map<ConversationId, ReadState> states = this.conversations.readStates(viewer, ids);
        Map<ConversationId, Activity> activities = activity.activityOf(viewer, states);
        Map<ConversationId, List<MembershipPeriod>> periods = this.conversations.periods(ids);
        // ADR 0055 (décision 14) : un ancien membre supprimé est signalé dans sa période d'appartenance.
        Set<UserId> closed = directory.closedAmong(periods.values().stream()
                .flatMap(List::stream)
                .map(MembershipPeriod::user)
                .distinct()
                .toList());
        return conversations.stream()
                .filter(c -> !listing || c.type() != ConversationType.DIRECT || counterpartActive(viewer, c, profiles))
                // Une directe dont l'autre compte est supprimé reste lisible, mais quitte la liste (décision 10).
                .map(c -> new ConversationSummary(
                        c.id(),
                        c.type(),
                        c.name(),
                        c.activeMembers().stream()
                                .filter(m -> profiles.containsKey(m.user()))
                                .map(m -> new MemberSummary(profiles.get(m.user()), m.role()))
                                .toList(),
                        c.createdAt(),
                        c.lastServerSeq(),
                        activities.getOrDefault(c.id(), Activity.NONE),
                        seenBy(states.get(c.id()), periods.getOrDefault(c.id(), List.of()), closed)))
                .toList();
    }

    private static boolean counterpartActive(UserId viewer, Conversation direct, Map<UserId, MemberProfile> profiles) {
        return direct.activeMembers().stream()
                .map(Member::user)
                .filter(user -> !user.equals(viewer))
                .allMatch(user ->
                        profiles.containsKey(user) && !profiles.get(user).deleted());
    }

    /**
     * ADR 0046 (point 7), API-01 : les seules périodes qui recoupent ce que le lecteur voit, les messages postérieurs à
     * son arrivée : ouvertes, ou closes après elle. Un membre parti avant lui reste inconnu.
     */
    private static List<SeenMembership> seenBy(
            @Nullable ReadState viewer, List<MembershipPeriod> periods, Set<UserId> closed) {
        if (viewer == null) {
            return List.of();
        }
        return periods.stream()
                .filter(period -> period.leftSeq().isEmpty() || period.leftSeq().getAsLong() > viewer.joinedSeq())
                .map(period -> new SeenMembership(period, closed.contains(period.user())))
                .toList();
    }
}

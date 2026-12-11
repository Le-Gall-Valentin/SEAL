package fr.vlegall.seal.conversations.application.handler;

import fr.vlegall.seal.common.ApplicationService;
import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.conversations.application.port.in.TypingUseCase;
import fr.vlegall.seal.conversations.domain.model.Conversation;
import fr.vlegall.seal.conversations.domain.model.ConversationException;
import fr.vlegall.seal.conversations.domain.model.ConversationId;
import fr.vlegall.seal.conversations.domain.model.ConversationType;
import fr.vlegall.seal.conversations.domain.model.Member;
import fr.vlegall.seal.conversations.domain.port.out.ConversationRepository;
import fr.vlegall.seal.conversations.domain.port.out.FriendshipPort;
import fr.vlegall.seal.conversations.domain.port.out.TypingNotificationPort;
import fr.vlegall.seal.conversations.domain.port.out.TypingPolicyPort;
import java.time.Clock;
import java.util.Set;
import java.util.stream.Collectors;
import org.springframework.transaction.annotation.Transactional;

@ApplicationService
public class TypingHandler implements TypingUseCase {

    private final ConversationRepository conversations;
    private final FriendshipPort friendships;
    private final TypingPolicyPort policy;
    private final TypingNotificationPort notifications;
    private final TypingThrottle throttle;

    public TypingHandler(
            ConversationRepository conversations,
            FriendshipPort friendships,
            TypingPolicyPort policy,
            TypingNotificationPort notifications,
            Clock clock) {
        this.conversations = conversations;
        this.friendships = friendships;
        this.policy = policy;
        this.notifications = notifications;
        this.throttle = new TypingThrottle(clock);
    }

    /**
     * CNV-09, ADR 0056 (décision 7) : appartenance active d'abord (CNV-06) ; puis, sans erreur, rien au-delà d'une trame
     * par 3 secondes, rien si la préférence de l'auteur est coupée (revérifiée ici, ACC-06), rien dans une directe sans
     * amitié (FRD-12 : le compte bloqué n'apprend rien). La préférence ne coupe que l'envoi.
     */
    @Override
    @Transactional(readOnly = true)
    public void typing(UserId typist, ConversationId id) {
        Conversation conversation =
                conversations.findForMember(id, typist).orElseThrow(ConversationException.NotFound::new);
        if (!throttle.allow(typist, id) || !policy.sendsTypingIndicators(typist)) {
            return;
        }
        Set<UserId> others = conversation.activeMembers().stream()
                .map(Member::user)
                .filter(user -> !user.equals(typist))
                .collect(Collectors.toUnmodifiableSet());
        if (others.isEmpty()
                || conversation.type() == ConversationType.DIRECT && !friendships.areAllFriends(typist, others)) {
            return;
        }
        notifications.typing(id, typist, others);
    }
}

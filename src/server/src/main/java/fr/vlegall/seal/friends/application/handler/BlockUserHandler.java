package fr.vlegall.seal.friends.application.handler;

import fr.vlegall.seal.common.ApplicationService;
import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.friends.application.port.in.BlockUserUseCase;
import fr.vlegall.seal.friends.domain.model.BlockOutcome;
import fr.vlegall.seal.friends.domain.model.FriendRequest;
import fr.vlegall.seal.friends.domain.model.UserPair;
import fr.vlegall.seal.friends.domain.port.out.BlockRepository;
import fr.vlegall.seal.friends.domain.port.out.DirectoryPort;
import fr.vlegall.seal.friends.domain.port.out.FriendNotificationPort;
import fr.vlegall.seal.friends.domain.port.out.FriendRequestRepository;
import fr.vlegall.seal.friends.domain.port.out.FriendsEventPort;
import fr.vlegall.seal.friends.domain.port.out.FriendshipRepository;
import java.time.Clock;
import java.util.Optional;
import org.springframework.transaction.annotation.Transactional;

/**
 * FRD-12, ADR 0056 (décision 6) : bloquer efface l'amitié et l'invitation en attente de la paire, dans la même
 * transaction ; les groupes communs ne changent pas.
 */
@ApplicationService
public class BlockUserHandler implements BlockUserUseCase {

    private final DirectoryPort directory;
    private final BlockRepository blocks;
    private final FriendshipRepository friendships;
    private final FriendRequestRepository requests;
    private final FriendsEventPort events;
    private final FriendNotificationPort notifications;
    private final Clock clock;

    public BlockUserHandler(
            DirectoryPort directory,
            BlockRepository blocks,
            FriendshipRepository friendships,
            FriendRequestRepository requests,
            FriendsEventPort events,
            FriendNotificationPort notifications,
            Clock clock) {
        this.directory = directory;
        this.blocks = blocks;
        this.friendships = friendships;
        this.requests = requests;
        this.events = events;
        this.notifications = notifications;
        this.clock = clock;
    }

    @Override
    @Transactional
    public BlockOutcome block(UserId user, UserId target) {
        if (user.equals(target)) {
            return BlockOutcome.SELF;
        }
        // ACC-07 : le compte visé d'abord, comme la suppression : une suppression en cours passe avant, et le blocage
        // trouve alors le compte supprimé ; aucune ligne ne vise un compte supprimé.
        if (!directory.lockActive(target)) {
            return BlockOutcome.NOT_FOUND;
        }
        UserPair pair = UserPair.of(user, target);
        // ADR 0037 : le verrou de l'invitation, puis celui de la paire. Une acceptation qui tient l'invitation finit
        // avant : l'amitié qu'elle crée est effacée ci-dessous ; une acceptation suivante ne la trouve plus. Limite
        // assumée (ADR 0056, décision 18) : une invitation née entre cette lecture et le verrou de la paire, acceptée
        // au même instant par l'auteur du blocage, interbloque les deux transactions ; PostgreSQL en annule une, sans
        // rien laisser d'incohérent.
        Optional<FriendRequest> pending =
                requests.pendingBetween(pair).flatMap(request -> requests.lockPending(request.id()));
        requests.lockPair(pair);
        boolean created = blocks.block(user, target, clock.instant());
        requests.forgetPendingBetween(pair);
        boolean dissolved = friendships.dissolve(pair);
        if (dissolved) {
            events.friendRemoved(user, target);
        }
        // L'autre compte n'apprend rien qu'un geste ordinaire ne lui aurait appris (FRD-03) : un retrait d'ami, ou la
        // révocation d'une invitation qu'on lui avait envoyée, lui sont annoncés ; un refus ne l'est pas (ADR 0044).
        if (dissolved || pending.filter(request -> request.sentBy(user)).isPresent()) {
            notifications.relationChanged(user, target);
        } else if (created || pending.isPresent()) {
            notifications.relationChangedFor(user, target);
        }
        return BlockOutcome.BLOCKED;
    }
}

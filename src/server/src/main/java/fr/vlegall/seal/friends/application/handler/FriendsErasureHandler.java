package fr.vlegall.seal.friends.application.handler;

import fr.vlegall.seal.common.ApplicationService;
import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.friends.application.port.in.EraseFriendsUseCase;
import fr.vlegall.seal.friends.domain.port.out.BlockRepository;
import fr.vlegall.seal.friends.domain.port.out.FriendRequestRepository;
import fr.vlegall.seal.friends.domain.port.out.FriendshipRepository;
import org.springframework.transaction.annotation.Transactional;

@ApplicationService
public class FriendsErasureHandler implements EraseFriendsUseCase {

    private final FriendRequestRepository requests;
    private final FriendshipRepository friendships;
    private final BlockRepository blocks;

    public FriendsErasureHandler(
            FriendRequestRepository requests, FriendshipRepository friendships, BlockRepository blocks) {
        this.requests = requests;
        this.friendships = friendships;
        this.blocks = blocks;
    }

    /**
     * ADR 0037 (obligations d'ACC-07) : les invitations d'abord, verrous de ligne compris ; une acceptation en cours, qui
     * tient le verrou de son invitation, finit avant, et l'amitié qu'elle crée est effacée ensuite. Une acceptation
     * suivante ne trouve plus l'invitation.
     */
    @Override
    @Transactional
    public void wipe(UserId user) {
        requests.forgetAllOf(user);
        friendships.forgetAllOf(user);
        blocks.forgetAllOf(user);
    }
}

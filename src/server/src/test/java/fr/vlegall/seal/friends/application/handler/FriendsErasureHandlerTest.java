package fr.vlegall.seal.friends.application.handler;

import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.mock;

import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.friends.domain.port.out.BlockRepository;
import fr.vlegall.seal.friends.domain.port.out.FriendRequestRepository;
import fr.vlegall.seal.friends.domain.port.out.FriendshipRepository;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.mockito.InOrder;

/** ACC-07, ADR 0037 : l'effacement des amis, dans l'ordre qui protège d'une acceptation concurrente. */
class FriendsErasureHandlerTest {

    private final FriendRequestRepository requests = mock(FriendRequestRepository.class);
    private final FriendshipRepository friendships = mock(FriendshipRepository.class);
    private final BlockRepository blocks = mock(BlockRepository.class);
    private final FriendsErasureHandler handler = new FriendsErasureHandler(requests, friendships, blocks);

    @Test
    @DisplayName("ACC-07, ADR 0037 : les invitations d'abord, puis les amitiés, puis les blocages")
    void acc07WipesRequestsBeforeFriendships() {
        UserId user = new UserId(UUID.randomUUID());

        handler.wipe(user);

        InOrder order = inOrder(requests, friendships, blocks);
        order.verify(requests).forgetAllOf(user);
        order.verify(friendships).forgetAllOf(user);
        order.verify(blocks).forgetAllOf(user);
        order.verifyNoMoreInteractions();
    }
}

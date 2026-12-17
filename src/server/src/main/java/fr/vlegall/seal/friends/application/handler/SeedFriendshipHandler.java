package fr.vlegall.seal.friends.application.handler;

import fr.vlegall.seal.common.ApplicationService;
import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.friends.application.port.in.SeedFriendshipUseCase;
import fr.vlegall.seal.friends.domain.model.UserPair;
import fr.vlegall.seal.friends.domain.port.out.FriendshipRepository;
import java.time.Clock;
import org.springframework.transaction.annotation.Transactional;

/** OPS-04 : l'amitié est créée si elle n'existe pas ; la clé de la paire reste juge d'un doublon (ADR 0037). */
@ApplicationService
public class SeedFriendshipHandler implements SeedFriendshipUseCase {

    private final FriendshipRepository friendships;
    private final Clock clock;

    public SeedFriendshipHandler(FriendshipRepository friendships, Clock clock) {
        this.friendships = friendships;
        this.clock = clock;
    }

    @Override
    @Transactional
    public boolean befriend(UserId a, UserId b) {
        return friendships.create(UserPair.of(a, b), clock.instant());
    }
}

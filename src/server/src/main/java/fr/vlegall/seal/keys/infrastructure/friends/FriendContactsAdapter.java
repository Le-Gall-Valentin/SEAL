package fr.vlegall.seal.keys.infrastructure.friends;

import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.friends.application.port.in.FriendshipQuery;
import fr.vlegall.seal.keys.domain.port.out.KeyContactsPort;
import java.util.Set;
import org.springframework.stereotype.Component;

/** KEY-34, ADR 0046 : les amis du titulaire, demandés au contexte {@code friends} (ADR 0008, règle 7). */
@Component
public class FriendContactsAdapter implements KeyContactsPort {

    private final FriendshipQuery friendships;

    public FriendContactsAdapter(FriendshipQuery friendships) {
        this.friendships = friendships;
    }

    @Override
    public Set<UserId> contactsOf(UserId owner) {
        return friendships.friendsOf(owner);
    }
}

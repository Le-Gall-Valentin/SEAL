package fr.vlegall.seal.identity.infrastructure.conversations;

import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.conversations.application.port.in.ConversationMembershipQuery;
import fr.vlegall.seal.identity.domain.port.out.GroupMembershipPort;
import org.springframework.stereotype.Component;

/** ACC-07 : demande au contexte {@code conversations}, par son port d'entrée, si le compte est dans un groupe. */
@Component
public class GroupMembershipAdapter implements GroupMembershipPort {

    private final ConversationMembershipQuery memberships;

    public GroupMembershipAdapter(ConversationMembershipQuery memberships) {
        this.memberships = memberships;
    }

    @Override
    public boolean activeInGroup(UserId user) {
        return memberships.activeInGroup(user);
    }
}

package fr.vlegall.seal.keys.infrastructure.conversations;

import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.conversations.application.port.in.ConversationMembershipQuery;
import fr.vlegall.seal.keys.domain.port.out.KeyContactsPort;
import java.util.Set;
import org.springframework.stereotype.Component;

/** KEY-34, ADR 0046 : les membres des conversations du titulaire, demandés au contexte {@code conversations}. */
@Component
public class ConversationContactsAdapter implements KeyContactsPort {

    private final ConversationMembershipQuery memberships;

    public ConversationContactsAdapter(ConversationMembershipQuery memberships) {
        this.memberships = memberships;
    }

    @Override
    public Set<UserId> contactsOf(UserId owner) {
        return memberships.contactsOf(owner);
    }
}

package fr.vlegall.seal.messaging.infrastructure.conversations;

import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.conversations.application.port.in.ConversationMembershipQuery;
import fr.vlegall.seal.messaging.domain.port.out.ConversationMemberPort;
import java.util.UUID;
import org.springframework.stereotype.Component;

/**
 * CNV-07, ADR 0056 (décision 24) : demande au contexte {@code conversations}, par son port d'entrée (ADR 0008, règle
 * 7), si l'auteur d'un accusé est encore membre actif de la conversation du message.
 */
@Component
public class ConversationMemberAdapter implements ConversationMemberPort {

    private final ConversationMembershipQuery memberships;

    public ConversationMemberAdapter(ConversationMembershipQuery memberships) {
        this.memberships = memberships;
    }

    @Override
    public boolean activeMember(UserId user, UUID conversationId) {
        return memberships.activeMember(user, conversationId);
    }
}

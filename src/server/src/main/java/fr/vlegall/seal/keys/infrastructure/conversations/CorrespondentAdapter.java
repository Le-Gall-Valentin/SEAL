package fr.vlegall.seal.keys.infrastructure.conversations;

import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.conversations.application.port.in.ConversationMembershipQuery;
import fr.vlegall.seal.keys.domain.port.out.CorrespondentPort;
import org.springframework.stereotype.Component;

/**
 * ADR 0046 (point 5), ADR 0052 (décision 1) : demande au contexte {@code conversations}, par son port d'entrée (ADR 0008, règle 7), si le
 * titulaire d'un certificat figure dans l'historique de l'appelant.
 */
@Component
public class CorrespondentAdapter implements CorrespondentPort {

    private final ConversationMembershipQuery memberships;

    public CorrespondentAdapter(ConversationMembershipQuery memberships) {
        this.memberships = memberships;
    }

    @Override
    public boolean correspondents(UserId caller, UserId owner) {
        return memberships.everShared(caller, owner);
    }

    @Override
    public boolean signsReadableGroupOp(UserId caller, UserId owner, byte[] serial) {
        return memberships.readsActorCertificate(caller, owner, serial);
    }
}

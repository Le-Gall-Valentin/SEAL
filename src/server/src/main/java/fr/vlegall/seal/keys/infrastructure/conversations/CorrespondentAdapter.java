package fr.vlegall.seal.keys.infrastructure.conversations;

import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.conversations.application.port.in.ConversationMembershipQuery;
import fr.vlegall.seal.keys.domain.port.out.CorrespondentPort;
import java.time.Instant;
import org.springframework.stereotype.Component;

/**
 * ADR 0046 (point 5), ADR 0052 (décision 1), ADR 0053 (décision 6) : demande au contexte {@code conversations}, par son
 * port d'entrée (ADR 0008, règle 7), si le titulaire d'un certificat figure dans l'historique de l'appelant, ou si ce
 * certificat, par son numéro de série, signe une opération d'un journal de groupe qu'il peut lire.
 */
@Component
public class CorrespondentAdapter implements CorrespondentPort {

    private final ConversationMembershipQuery memberships;

    public CorrespondentAdapter(ConversationMembershipQuery memberships) {
        this.memberships = memberships;
    }

    @Override
    public boolean correspondents(UserId caller, UserId owner, Instant issuedAt) {
        return memberships.everShared(caller, owner, issuedAt);
    }

    @Override
    public boolean signsReadableGroupOp(UserId caller, UserId owner, byte[] serial) {
        return memberships.readsActorCertificate(caller, owner, serial);
    }
}

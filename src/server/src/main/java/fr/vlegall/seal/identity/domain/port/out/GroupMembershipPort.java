package fr.vlegall.seal.identity.domain.port.out;

import fr.vlegall.seal.common.UserId;

/** ACC-07, ADR 0055 (décision 10) : le compte est-il encore membre actif d'un groupe ? */
public interface GroupMembershipPort {

    boolean activeInGroup(UserId user);
}

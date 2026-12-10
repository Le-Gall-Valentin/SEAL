package fr.vlegall.seal.conversations.domain.port.out;

import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.conversations.domain.model.MemberProfile;
import java.util.Collection;
import java.util.List;
import java.util.Set;

/** Profils des comptes actifs (contexte {@code identity}) ; un compte inactif ou inconnu est absent de la réponse. */
public interface MemberDirectoryPort {

    List<MemberProfile> activeProfiles(Collection<UserId> users);

    /** ACC-07, ADR 0055 : les comptes supprimés parmi ceux demandés. */
    Set<UserId> closedAmong(Collection<UserId> users);
}

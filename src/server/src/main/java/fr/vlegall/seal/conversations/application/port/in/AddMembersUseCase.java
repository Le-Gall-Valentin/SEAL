package fr.vlegall.seal.conversations.application.port.in;

import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.conversations.domain.model.ConversationId;
import fr.vlegall.seal.conversations.domain.model.ConversationSummary;
import fr.vlegall.seal.conversations.domain.model.GroupOpSignature;
import java.util.Set;

/** GRP-03, FRD-21, GRP-10 : tout membre ajoute ses propres amis, par l'opération ADD signée ; 50 membres au plus. */
public interface AddMembersUseCase {

    /** {@code admit} plutôt que {@code add} : SpotBugs prend une méthode {@code add…} pour celle d'une collection. */
    ConversationSummary admit(UserId caller, ConversationId id, Set<UserId> newcomers, GroupOpSignature op);
}

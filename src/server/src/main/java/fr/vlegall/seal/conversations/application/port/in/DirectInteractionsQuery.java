package fr.vlegall.seal.conversations.application.port.in;

import fr.vlegall.seal.common.UserId;
import java.util.Collection;
import java.util.Map;

/**
 * FRD-10, ADR 0046 : les échanges de {@code user} avec chacun de {@code friends} dans leur conversation directe, dans
 * les deux sens (CDC 10, « messages échangés en direct »). Un ami sans directe ni message est absent. Demandé par
 * {@code friends} (ADR 0008, règle 7).
 */
public interface DirectInteractionsQuery {

    Map<UserId, DirectInteraction> between(UserId user, Collection<UserId> friends);
}

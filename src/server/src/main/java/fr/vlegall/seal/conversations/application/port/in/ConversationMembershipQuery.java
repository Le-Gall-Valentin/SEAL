package fr.vlegall.seal.conversations.application.port.in;

import fr.vlegall.seal.common.UserId;
import java.util.Set;

/**
 * API-02, ADR 0039 (point 7) : deux comptes sont-ils membres actifs d'un même groupe ? Une conversation directe ne
 * compte pas : elle repose sur l'amitié. Demandé par le contexte {@code keys} (ADR 0008, règle 7) ; la signature ne
 * porte que {@link UserId}.
 */
public interface ConversationMembershipQuery {

    boolean shareGroup(UserId a, UserId b);

    /**
     * ADR 0046 (point 5) : {@code owner} est ou a été membre d'une conversation où {@code caller} est membre actif,
     * conversation directe comprise. Sert à lire le certificat d'un message de l'historique.
     */
    boolean everShared(UserId caller, UserId owner);

    /** KEY-34, ADR 0046 : les membres actifs des conversations où {@code user} est actif, lui excepté. */
    Set<UserId> contactsOf(UserId user);
}

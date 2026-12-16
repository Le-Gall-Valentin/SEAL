package fr.vlegall.seal.conversations.domain.port.out;

import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.conversations.domain.model.ConversationId;
import fr.vlegall.seal.conversations.domain.model.SignedGroupOp;
import java.util.Collection;
import java.util.List;
import java.util.Map;

/** GRP-10, GRP-11 : le journal signé d'un groupe, dont la clé (conversation, seq) sérialise les opérations. */
public interface GroupOpRepository {

    /** GRP-12 : toutes les opérations du groupe, par {@code seq} croissant ; vide pour un groupe sans journal. */
    List<SignedGroupOp> chain(ConversationId id);

    /**
     * CNV-07, ADR 0056 (décision 30), ADR 0057 (décision 11) : pour chaque groupe que {@code reader} a quitté, son
     * journal lu en une requête jusqu'à l'opération de son dernier départ (LEAVE de sa main, ou REMOVE qui le vise),
     * rien après. Absent si le journal ne dit aucun départ, ou si une arrivée de {@code reader} le suit : l'appelant
     * échoue alors fermé. Les colonnes ne servent qu'à borner la lecture ; chaque opération reste décodée de ses octets.
     */
    Map<ConversationId, List<SignedGroupOp>> chainsUpToDeparture(UserId reader, Collection<ConversationId> ids);

    /**
     * ADR 0052 (décision 1) : les groupes dont {@code actor} a signé une opération et dont {@code reader} est ou a été
     * membre ; à confronter à {@link fr.vlegall.seal.conversations.domain.model.GroupJournal#readableUpTo}.
     */
    List<ConversationId> actedIn(UserId actor, UserId reader);

    /**
     * GRP-11 : garde l'opération dans le journal ; faux si son {@code seq} est déjà pris dans ce groupe. {@code keep}
     * plutôt que {@code append} : SpotBugs prend une méthode {@code append…} pour celle d'une collection.
     */
    boolean keep(SignedGroupOp signed);
}

package fr.vlegall.seal.conversations.domain.port.out;

import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.conversations.domain.model.Conversation;
import fr.vlegall.seal.conversations.domain.model.ConversationId;
import fr.vlegall.seal.conversations.domain.model.DirectKey;
import fr.vlegall.seal.conversations.domain.model.MembershipPeriod;
import fr.vlegall.seal.conversations.domain.model.ReadState;
import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;

/** Conversations et membres ({@code conversations}, {@code conversation_members}, ADR 0039). */
public interface ConversationRepository {

    /** CNV-01 : crée la directe de la paire et ses deux membres si elle n'existe pas ; vrai si cet appel l'a créée. */
    boolean createDirect(DirectKey key, UserId a, UserId b, Instant at);

    Optional<Conversation> findDirect(DirectKey key);

    /** CNV-03 : le groupe et ses membres initiaux ; faux si son identifiant, tiré par le client, est déjà pris. */
    boolean createGroup(Conversation group);

    /** CNV-06 : la conversation dont {@code member} est membre actif, sans verrou ; vide sinon. */
    Optional<Conversation> findForMember(ConversationId id, UserId member);

    /** CNV-06, CNV-07 : comme {@link #findForMember}, ou le groupe dont {@code reader} est un ancien membre. */
    Optional<Conversation> findForReader(ConversationId id, UserId reader);

    /**
     * GRP-03 : comme {@link #findForMember}, verrouillée jusqu'à la fin de la transaction ({@code FOR UPDATE}) ;
     * l'appartenance est jugée une fois le verrou obtenu : un membre exclu pendant l'attente reçoit vide.
     */
    Optional<Conversation> lockForMember(ConversationId id, UserId member);

    /** Enregistre le passage de {@code before} à {@code after} : arrivées, départs (à {@code at}), rôles et nom. */
    void save(Conversation before, Conversation after, Instant at);

    /**
     * CNV-04, CNV-07 : conversations où {@code member} est actif, et groupes qu'il a quittés, après {@code after},
     * triées par identifiant.
     */
    List<Conversation> pageForMember(UserId member, Optional<ConversationId> after, int limit);

    /** API-02 : vrai si les deux comptes sont membres actifs d'un même groupe ; une directe ne compte pas. */
    boolean shareActiveGroup(UserId a, UserId b);

    /**
     * ADR 0046 (points 5 et 7), ADR 0061 (décisions 2 et 15) : vrai si {@code owner} est ou a été membre d'une
     * conversation où {@code caller} est ou a été membre, directe comprise, pendant une période qui recoupe sa dernière
     * appartenance ; parti, {@code caller} ne voit qu'un certificat émis ({@code issuedAt}) avant son départ.
     */
    boolean everShared(UserId caller, UserId owner, Instant issuedAt);

    /** KEY-34 : les membres actifs des conversations où {@code user} est actif, lui excepté. */
    Set<UserId> contactsOf(UserId user);

    /** FRD-10 : la conversation directe de {@code user} avec chacun de {@code others} qui en a une. */
    Map<UserId, ConversationId> directsWith(UserId user, Collection<UserId> others);

    /** DATA-02 : le {@code serverSeq} suivant, par {@code UPDATE … RETURNING}, dans la transaction de l'envoi. */
    long allocateServerSeq(ConversationId id);

    /**
     * CNV-04, CNV-07 : arrivée, pointeur de lecture et départ de la dernière appartenance de {@code member} à chaque
     * conversation où il est actif, et à chaque groupe qu'il a quitté.
     */
    Map<ConversationId, ReadState> readStates(UserId member, Collection<ConversationId> ids);

    /**
     * CNV-08 en P0 (ADR 0043, point 8) : avance le pointeur de {@code member}, sans jamais le reculer ni dépasser
     * {@code lastServerSeq}. Faux si {@code member} n'est pas membre actif.
     */
    boolean markRead(ConversationId id, UserId member, long upToServerSeq);

    /** ADR 0046 (point 4) : périodes d'appartenance de chaque conversation, anciens membres compris. */
    Map<ConversationId, List<MembershipPeriod>> periods(Collection<ConversationId> ids);

    /** ACC-07 : {@code user} est membre actif d'au moins un groupe. */
    boolean activeInGroup(UserId user);
}

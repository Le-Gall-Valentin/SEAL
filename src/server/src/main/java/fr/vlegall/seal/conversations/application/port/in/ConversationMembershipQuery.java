package fr.vlegall.seal.conversations.application.port.in;

import fr.vlegall.seal.common.UserId;
import java.time.Instant;
import java.util.Set;
import java.util.UUID;

/**
 * Appartenances vues des autres contextes (ADR 0008, règle 7) ; la signature ne porte que {@link UserId}. API-02 et
 * ADR 0039 (point 7) pour {@link #shareGroup}, ADR 0046 pour l'historique ({@link #everShared}) et les annonces
 * ({@link #contactsOf}). Demandé par les contextes {@code keys}, {@code identity} et {@code messaging}.
 */
public interface ConversationMembershipQuery {

    /** API-02 : membres actifs d'un même groupe ; une directe ne compte pas, elle repose sur l'amitié. */
    boolean shareGroup(UserId a, UserId b);

    /**
     * ADR 0046 (points 5 et 7), ADR 0061 (décisions 2 et 15) : {@code owner} est ou a été membre d'une conversation où
     * {@code caller} est ou a été membre, directe comprise, pendant une période qui recoupe sa dernière appartenance ;
     * parti, {@code caller} ne voit qu'un certificat émis ({@code issuedAt}) avant son départ. Sert à lire le
     * certificat d'un message de l'historique.
     */
    boolean everShared(UserId caller, UserId owner, Instant issuedAt);

    /**
     * ADR 0052 (décision 1), ADR 0053 (décision 6) : {@code actor} a signé, sous le certificat {@code serial}, une
     * opération du journal d'un groupe que {@code caller} peut lire (GRP-12, CNV-07). Sert à vérifier ce journal depuis
     * CREATE, même pour un acteur parti avant l'arrivée de {@code caller}.
     */
    boolean readsActorCertificate(UserId caller, UserId actor, byte[] serial);

    /** KEY-34, ADR 0046 : les membres actifs des conversations où {@code user} est actif, lui excepté. */
    Set<UserId> contactsOf(UserId user);

    /** ACC-07, ADR 0055 (décision 10) : {@code user} est membre actif d'au moins un groupe. */
    boolean activeInGroup(UserId user);

    /**
     * CNV-07, ADR 0056 (décision 24) : {@code user} est membre actif de la conversation {@code conversationId}, directe ou
     * groupe ; faux pour un ancien membre et pour une conversation inconnue. Demandé par le contexte {@code messaging}
     * (accusés).
     */
    boolean activeMember(UserId user, UUID conversationId);
}

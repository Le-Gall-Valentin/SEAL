package fr.vlegall.seal.friends.domain.port.out;

import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.friends.domain.model.Direction;
import fr.vlegall.seal.friends.domain.model.FriendRequest;
import fr.vlegall.seal.friends.domain.model.RequestStatus;
import fr.vlegall.seal.friends.domain.model.UserPair;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

/** Table {@code friend_requests}. */
public interface FriendRequestRepository {

    /**
     * FRD-01 : verrou de la paire jusqu'à la fin de la transaction. Inviter et répondre à une invitation de la même paire
     * se succèdent : aucune invitation ne naît entre deux comptes qui deviennent amis au même moment. Ordre imposé : un
     * geste qui verrouille aussi une invitation ({@link #lockPending}) prend ce verrou de ligne d'abord, la paire
     * ensuite, jamais l'inverse, sous peine d'interblocage (ADR 0037, Conséquences).
     */
    void lockPair(UserPair pair);

    /** FRD-01 : l'invitation en attente de la paire, quel que soit son sens. */
    Optional<FriendRequest> pendingBetween(UserPair pair);

    /**
     * FRD-01 : crée l'invitation en attente ; vide si la paire en a déjà une, dans un sens ou l'autre (index
     * {@code one_pending_request_per_pair}), sans interrompre la transaction en cours.
     */
    Optional<FriendRequest> createPending(UserId sender, UserId receiver, Instant createdAt);

    /**
     * Section 10.1 : l'invitation si elle est encore en attente, verrouillée jusqu'à la fin de la transaction ; une
     * transition concurrente attend, puis la trouve close.
     */
    Optional<FriendRequest> lockPending(UUID id);

    /**
     * Section 10.1 : clôt une invitation en attente.
     *
     * @throws IllegalStateException si elle n'est plus en attente (échec fermé)
     */
    void close(UUID id, RequestStatus status, Instant respondedAt);

    /** Section 14.4 : invitations en attente reçues ou envoyées, après {@code after}, triées par identifiant. */
    List<FriendRequest> pending(UserId user, Direction direction, Optional<UUID> after, int limit);

    /**
     * FRD-12 : efface l'invitation en attente de la paire, dans un sens ou l'autre. L'appelant tient déjà le verrou de la
     * paire, et celui de la ligne qu'il a pu lire avant (ordre de l'ADR 0037).
     */
    void forgetPendingBetween(UserPair pair);

    /** ACC-07 : efface toutes les invitations envoyées ou reçues par le compte, en prenant leurs verrous de ligne. */
    void forgetAllOf(UserId user);
}

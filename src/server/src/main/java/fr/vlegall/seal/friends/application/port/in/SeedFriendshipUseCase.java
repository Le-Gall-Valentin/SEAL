package fr.vlegall.seal.friends.application.port.in;

import fr.vlegall.seal.common.UserId;

/**
 * OPS-04, ADR 0058 (décision 7) : amitié directe entre deux comptes semés, sans invitation. Réservé au semeur du profil
 * {@code demo} : aucun contrôleur ne l'atteint (ArchitectureTest).
 */
public interface SeedFriendshipUseCase {

    /** Idempotent : faux si les deux comptes étaient déjà amis. */
    boolean befriend(UserId a, UserId b);
}
